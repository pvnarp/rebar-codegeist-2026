import { sql, type UpdateQueryResponse } from "@forge/sql";
import type {
  Assumption,
  Boundary,
  Component,
  ExtractStatus,
  Flow,
  SavedSystemModel,
  SystemModel,
} from "../extract/model";
import type { JobKey } from "./ai-jobs";
import { withSchema } from "./schema";
import { toSqlTime } from "./time";

interface ModelRow {
  text_hash: string;
  /** The AI pass's prompt version, which keys its parts and flows. */
  job_version: string | null;
  status: ExtractStatus;
  boundaries: string;
  assumptions: string;
  message: string | null;
}

interface ComponentRow {
  component_id: string;
  name: string;
  kind: Component["kind"];
  boundary_id: string | null;
  source_sids: string;
}

interface FlowRow {
  flow_id: string;
  from_id: string;
  to_id: string;
  data: string;
  crosses_boundary: number | string | boolean;
  source_sids: string;
}

const EMPTY: SystemModel = {
  components: [],
  flows: [],
  boundaries: [],
  assumptions: [],
};

const PART_TABLES = ["model_component", "model_flow"] as const;

/**
 * Loads the latest system model for a page: the published model row, and
 * the parts and flows saved by the same AI pass (page text and prompt
 * version, which names a section when the pass was for one).
 *
 * @param pageId The Confluence content id.
 * @param withVersion Also gives the pass's version, for the second look;
 *   the macro has no use for it.
 * @returns The model with its status, or null when none has been made.
 */
export function loadSystemModel(
  pageId: string,
  withVersion = false,
): Promise<SavedSystemModel | null> {
  return withSchema(async () => {
    const model = await sql
      .prepare<ModelRow>(
        `SELECT text_hash, job_version, status, boundaries, assumptions, message
         FROM system_model WHERE page_id = ?`,
      )
      .bindParams(pageId)
      .execute();
    const row = model.rows[0];
    if (row === undefined) {
      return null;
    }
    const [components, flows] = await Promise.all([
      sql
        .prepare<ComponentRow>(
          `SELECT component_id, name, kind, boundary_id, source_sids
           FROM model_component
           WHERE page_id = ? AND text_hash = ? AND job_version = ?
           ORDER BY position`,
        )
        .bindParams(pageId, row.text_hash, row.job_version ?? "")
        .execute(),
      sql
        .prepare<FlowRow>(
          `SELECT flow_id, from_id, to_id, data, crosses_boundary, source_sids
           FROM model_flow
           WHERE page_id = ? AND text_hash = ? AND job_version = ?
           ORDER BY position`,
        )
        .bindParams(pageId, row.text_hash, row.job_version ?? "")
        .execute(),
    ]);
    return {
      status: row.status,
      textHash: row.text_hash,
      message: row.message,
      ...(withVersion && row.job_version !== null
        ? { jobVersion: row.job_version }
        : {}),
      model: {
        boundaries: JSON.parse(row.boundaries) as Boundary[],
        assumptions: JSON.parse(row.assumptions) as Assumption[],
        components: components.rows.map((part) => ({
          id: part.component_id,
          name: part.name,
          kind: part.kind,
          boundary: part.boundary_id,
          source: JSON.parse(part.source_sids) as string[],
        })),
        flows: flows.rows.map((flow): Flow => ({
          id: flow.flow_id,
          from: flow.from_id,
          to: flow.to_id,
          data: flow.data,
          crossesBoundary:
            flow.crosses_boundary === true ||
            Number(flow.crosses_boundary) === 1,
          source: JSON.parse(flow.source_sids) as string[],
        })),
      },
    };
  });
}

/**
 * Saves the outcome of an extraction. Parts and flows are saved under the
 * AI pass they came from (page text and prompt version), so two passes,
 * even two sections of the same text, never touch each other's rows. The model row is published by one conditional write
 * that lands only while `ai_job` still holds this pass's text and prompt,
 * so a slow pass for older text can't replace a newer model. Then parts
 * and flows of texts that are neither published nor being drafted are
 * removed, so a pass that lost the race removes its own rows. Only a
 * ready model has parts; a page with too many parts, or a
 * failed extraction, publishes its status and note with none. Safe to
 * repeat: a retry replaces its own text's rows only.
 *
 * @param key The page text and prompt the extraction ran for.
 * @param promptVersion The extraction prompt's version.
 * @param status How the extraction went.
 * @param model The checked model, used only when status is ready.
 * @param message A note for the reader, or null.
 * @param now The time it finished.
 * @returns False when the page was drafted again while the extraction
 *   ran, so nothing was published.
 */
export function saveSystemModel(
  key: JobKey,
  promptVersion: string,
  status: ExtractStatus,
  model: SystemModel | null,
  message: string | null,
  now: Date,
): Promise<boolean> {
  return withSchema(async () => {
    const job = await sql
      .prepare<{ text_hash: string; prompt_version: string }>(
        "SELECT text_hash, prompt_version FROM ai_job WHERE page_id = ?",
      )
      .bindParams(key.pageId)
      .execute();
    const current = job.rows[0];
    if (
      current?.text_hash !== key.textHash ||
      current.prompt_version !== key.promptVersion
    ) {
      return false;
    }
    const { components, flows, boundaries, assumptions } =
      status === "ready" && model !== null ? model : EMPTY;
    for (const table of PART_TABLES) {
      await sql
        .prepare(
          `DELETE FROM ${table} WHERE page_id = ? AND text_hash = ? AND job_version = ?`,
        )
        .bindParams(key.pageId, key.textHash, key.promptVersion)
        .execute();
    }
    if (components.length > 0) {
      await sql
        .prepare(
          `INSERT INTO model_component (page_id, text_hash, job_version,
             position, component_id, name, kind, boundary_id, source_sids)
           VALUES ${components
             .map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?)")
             .join(", ")}`,
        )
        .bindParams(
          ...components.flatMap((part, position) => [
            key.pageId,
            key.textHash,
            key.promptVersion,
            position,
            part.id,
            part.name,
            part.kind,
            part.boundary,
            JSON.stringify(part.source),
          ]),
        )
        .execute();
    }
    if (flows.length > 0) {
      await sql
        .prepare(
          `INSERT INTO model_flow (page_id, text_hash, job_version, position,
             flow_id, from_id, to_id, data, crosses_boundary, source_sids)
           VALUES ${flows
             .map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
             .join(", ")}`,
        )
        .bindParams(
          ...flows.flatMap((flow, position) => [
            key.pageId,
            key.textHash,
            key.promptVersion,
            position,
            flow.id,
            flow.from,
            flow.to,
            flow.data,
            flow.crossesBoundary ? 1 : 0,
            JSON.stringify(flow.source),
          ]),
        )
        .execute();
    }
    const published = await sql
      .prepare<UpdateQueryResponse>(
        `INSERT INTO system_model (page_id, page_version, text_hash,
           prompt_version, status, boundaries, assumptions, message, updated_at,
           job_version)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM ai_job
         WHERE page_id = ? AND text_hash = ? AND prompt_version = ?
         ON DUPLICATE KEY UPDATE page_version = VALUES(page_version),
           text_hash = VALUES(text_hash), job_version = VALUES(job_version),
           prompt_version = VALUES(prompt_version), status = VALUES(status),
           boundaries = VALUES(boundaries), assumptions = VALUES(assumptions),
           message = VALUES(message), updated_at = VALUES(updated_at)`,
      )
      .bindParams(
        key.pageId,
        key.pageVersion,
        key.textHash,
        promptVersion,
        status,
        JSON.stringify(boundaries),
        JSON.stringify(assumptions),
        message,
        toSqlTime(now),
        key.promptVersion,
        key.pageId,
        key.textHash,
        key.promptVersion,
      )
      .execute();
    for (const table of PART_TABLES) {
      await sql
        .prepare(
          `DELETE FROM ${table} WHERE page_id = ?
           AND NOT EXISTS (SELECT 1 FROM system_model m WHERE m.page_id = ?
             AND m.text_hash = ${table}.text_hash
             AND m.job_version = ${table}.job_version)
           AND NOT EXISTS (SELECT 1 FROM ai_job j WHERE j.page_id = ?
             AND j.text_hash = ${table}.text_hash
             AND j.prompt_version = ${table}.job_version)`,
        )
        .bindParams(key.pageId, key.pageId, key.pageId)
        .execute();
    }
    return published.rows.affectedRows > 0;
  });
}
