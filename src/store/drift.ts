import { sql, type UpdateQueryResponse } from "@forge/sql";
import type { PartChange } from "../drift/diff";
import type { SystemModel } from "../extract/model";
import { STALE_AFTER_MS, takeRun, type Run } from "./ai-jobs";
import { withSchema } from "./schema";
import { fromSqlTime, toSqlTime } from "./time";

/** Where the second look for a page edit stands. */
export type DriftStatus = "queued" | "running" | "ready" | "failed";

/** The edited page version a second look is for, and the model it compares with. */
export interface DriftKey {
  pageId: string;
  pageVersion: number;
  /** The hash of the edited page's text. */
  textHash: string;
  /** The hash of the text the reviewed model was drawn from. */
  baseHash: string;
}

/** A second look, as saved. */
export interface Drift {
  status: DriftStatus;
  pageVersion: number;
  textHash: string;
  baseHash: string;
  changes: PartChange[];
  /** Ids of threats whose cited sentence was removed. */
  removedQuotes: string[];
  /** The edited page's model, once ready. */
  model: SystemModel | null;
  message: string | null;
  /**
   * When the look was queued, claimed or finished, in ISO 8601. Optional
   * only so older in-memory fixtures still type; loadDrift always sets it.
   */
  updatedAt?: string | null;
}

/** Why a second look was or wasn't started. */
export type DriftStart = "started" | "cached" | "busy" | Exclude<Run, "taken">;

interface DriftRow {
  page_version: number | string;
  text_hash: string;
  base_hash: string;
  status: DriftStatus;
  changes: string;
  removed_quotes: string;
  model: string | null;
  message: string | null;
  updated_at: string | null;
}

/**
 * Starts a second look for an edited page version. Nothing starts when
 * the same edit was already compared with the same reviewed model, when
 * one for it is still running, or when takeRun refuses a run: the second
 * look shares the page's cooldown, the page's daily cap and the site's
 * daily cap with the drafting pass. So an edit made within the cooldown
 * of the page's last run gets no second look; the next edit does.
 *
 * @param key The edited version and the reviewed model.
 * @param now The time it starts.
 * @returns Whether the caller should run the extraction.
 */
export function startDrift(key: DriftKey, now: Date): Promise<DriftStart> {
  return withSchema(async () => {
    const row = await readRow(key.pageId);
    if (row?.text_hash === key.textHash && row.base_hash === key.baseHash) {
      if (row.status === "ready") {
        return "cached";
      }
      const updated = Date.parse(fromSqlTime(row.updated_at) ?? "");
      if (
        (row.status === "queued" || row.status === "running") &&
        now.getTime() - updated < STALE_AFTER_MS
      ) {
        return "busy";
      }
    }
    const run = await takeRun(key.pageId, now);
    if (run !== "taken") {
      return run;
    }
    await sql
      .prepare(
        `INSERT INTO drift (page_id, page_version, text_hash, base_hash, status,
           changes, removed_quotes, model, message, updated_at)
         VALUES (?, ?, ?, ?, 'queued', '[]', '[]', NULL, NULL, ?)
         ON DUPLICATE KEY UPDATE page_version = VALUES(page_version),
           text_hash = VALUES(text_hash), base_hash = VALUES(base_hash),
           status = 'queued', changes = '[]', removed_quotes = '[]',
           model = NULL, message = NULL, updated_at = VALUES(updated_at)`,
      )
      .bindParams(
        key.pageId,
        key.pageVersion,
        key.textHash,
        key.baseHash,
        toSqlTime(now),
      )
      .execute();
    return "started";
  });
}

/**
 * Claims a queued second look: moves it from queued to running in one
 * conditional update, so a repeated queue delivery pays for no second
 * model call.
 *
 * @param key The edited version and the reviewed model.
 * @param now The time it starts.
 * @returns False when the look is already running or finished, or a
 *   newer edit took its place.
 */
export function claimDrift(key: DriftKey, now: Date): Promise<boolean> {
  return withSchema(async () => {
    const result = await sql
      .prepare<UpdateQueryResponse>(
        `UPDATE drift SET status = 'running', updated_at = ?
         WHERE page_id = ? AND text_hash = ? AND base_hash = ?
           AND status = 'queued'`,
      )
      .bindParams(toSqlTime(now), key.pageId, key.textHash, key.baseHash)
      .execute();
    return result.rows.affectedRows === 1;
  });
}

/**
 * Saves how a second look went, only while it is still the latest for
 * its page, so a slow look at an older edit never replaces a newer one.
 *
 * @param key The edited version and the reviewed model.
 * @param outcome What changed and the edited page's model, or a note on
 *   why it failed.
 * @param now The time it finished.
 * @returns False when a newer edit took its place.
 */
export function finishDrift(
  key: DriftKey,
  outcome:
    | { changes: PartChange[]; removedQuotes: string[]; model: SystemModel }
    | { message: string },
  now: Date,
): Promise<boolean> {
  return withSchema(async () => {
    const ready = "changes" in outcome;
    const result = await sql
      .prepare<UpdateQueryResponse>(
        `UPDATE drift SET status = ?, changes = ?, removed_quotes = ?,
           model = ?, message = ?, updated_at = ?
         WHERE page_id = ? AND text_hash = ? AND base_hash = ?`,
      )
      .bindParams(
        ready ? "ready" : "failed",
        JSON.stringify(ready ? outcome.changes : []),
        JSON.stringify(ready ? outcome.removedQuotes : []),
        ready ? JSON.stringify(outcome.model) : null,
        ready ? null : outcome.message,
        toSqlTime(now),
        key.pageId,
        key.textHash,
        key.baseHash,
      )
      .execute();
    return result.rows.affectedRows > 0;
  });
}

/**
 * Loads the second look for a page.
 *
 * @param pageId The Confluence content id.
 * @returns The second look, or null when the page has none.
 */
export function loadDrift(pageId: string): Promise<Drift | null> {
  return withSchema(async () => {
    const row = await readRow(pageId);
    return row === undefined
      ? null
      : {
          status: row.status,
          pageVersion: Number(row.page_version),
          textHash: row.text_hash,
          baseHash: row.base_hash,
          changes: JSON.parse(row.changes) as PartChange[],
          removedQuotes: JSON.parse(row.removed_quotes) as string[],
          model:
            row.model === null ? null : (JSON.parse(row.model) as SystemModel),
          message: row.message,
          updatedAt: fromSqlTime(row.updated_at),
        };
  });
}

/**
 * Whether the page changed since its threat model was reviewed: a ready
 * second look against the model that is still published.
 *
 * @param pageId The Confluence content id.
 * @returns True when the byline should show the page as changed.
 */
export function changedSinceReview(pageId: string): Promise<boolean> {
  return withSchema(async () => {
    const result = await sql
      .prepare<{ found: number }>(
        `SELECT 1 AS found FROM drift d JOIN system_model m
           ON m.page_id = d.page_id AND m.text_hash = d.base_hash
         WHERE d.page_id = ? AND d.status = 'ready'`,
      )
      .bindParams(pageId)
      .execute();
    return result.rows.length > 0;
  });
}

/**
 * Removes a page's second look, such as once its changed parts were
 * drafted or the page went back to the reviewed text.
 *
 * @param pageId The Confluence content id.
 */
export function clearDrift(pageId: string): Promise<void> {
  return withSchema(async () => {
    await sql
      .prepare("DELETE FROM drift WHERE page_id = ?")
      .bindParams(pageId)
      .execute();
  });
}

/** Every table that holds rows for a page, keyed by `page_id`. */
const PAGE_TABLES = [
  "model",
  "sentence",
  "threat",
  "event",
  "jira_target",
  "story",
  "ai_job",
  "system_model",
  "component",
  "flow",
  "model_component",
  "model_flow",
  "drift",
  "ai_page_usage",
] as const;

/**
 * Deletes everything Rebar stored for a page, when the page is deleted:
 * its text, threats, reviews and their history, models and links to
 * stories. The Jira stories themselves stay in Jira. Safe to repeat.
 *
 * @param pageId The Confluence content id.
 */
export function deletePageData(pageId: string): Promise<void> {
  return withSchema(async () => {
    for (const table of PAGE_TABLES) {
      await sql
        .prepare(`DELETE FROM ${table} WHERE page_id = ?`)
        .bindParams(pageId)
        .execute();
    }
  });
}

async function readRow(pageId: string): Promise<DriftRow | undefined> {
  const result = await sql
    .prepare<DriftRow>(
      `SELECT page_version, text_hash, base_hash, status, changes,
         removed_quotes, model, message, updated_at
       FROM drift WHERE page_id = ?`,
    )
    .bindParams(pageId)
    .execute();
  return result.rows[0];
}
