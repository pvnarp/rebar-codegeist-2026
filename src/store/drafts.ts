import { createHash } from "node:crypto";
import { sql } from "@forge/sql";
import type {
  DismissReason,
  Draft,
  ReviewedThreat,
  SavedDraft,
  Sentence,
  Story,
  Threat,
  ThreatStatus,
} from "../api/types";
import { bySeverity } from "../draft/severity";
import { loadStories } from "./jira";
import { withSchema } from "./schema";
import { fromSqlTime, toSqlTime } from "./time";

/** Sentences per insert statement, to keep each statement small. */
const SENTENCE_BATCH = 100;

/**
 * The threat fields kept as one JSON text column, with the text of its
 * source sentences, so a threat a later draft drops still quotes them.
 */
type ThreatBody = Pick<ReviewedThreat, "quotes"> &
  Pick<
    Threat,
    | "part"
    | "title"
    | "attackStory"
    | "likelihood"
    | "impact"
    | "mitigation"
    | "acceptanceCriteria"
  >;

interface ModelRow {
  page_title: string;
  page_version: number | string;
  notes: string;
  /** When the draft was saved, in UTC. */
  created_at?: string | null;
}

/** A threat row as Forge SQL returns it. Numbers may come back as text. */
export interface ThreatRow {
  threat_id: string;
  stride: Threat["stride"];
  severity: Threat["severity"];
  source_sids: string;
  body: string;
  origin: Threat["origin"];
  status: ThreatStatus;
  dismiss_reason: DismissReason | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  /** Null on rows reviewed before v024 added it. */
  reviewed_zone?: string | null;
  last_seen_version: number | string;
}

/**
 * Saves a new draft for a page. Reviews of threats that the draft finds
 * again are kept. Unreviewed threats it no longer finds are removed;
 * reviewed ones stay, marked as no longer current. Threats people added
 * stay current, and so do unreviewed AI threats when the page's sentences
 * are the same as the last draft's.
 *
 * @param pageId The Confluence content id.
 * @param draft The new draft.
 * @param actor Account id of the person who drafted it.
 * @param now The time of the draft.
 */
export function saveDraft(
  pageId: string,
  draft: Draft,
  actor: string,
  now: Date,
): Promise<void> {
  return withSchema(() => writeDraft(pageId, draft, actor, now));
}

async function writeDraft(
  pageId: string,
  draft: Draft,
  actor: string,
  now: Date,
): Promise<void> {
  await sql
    .prepare(
      `INSERT INTO model (page_id, page_title, page_version, notes, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE page_title = VALUES(page_title),
         page_version = VALUES(page_version), notes = VALUES(notes),
         created_by = VALUES(created_by), created_at = VALUES(created_at)`,
    )
    .bindParams(
      pageId,
      draft.pageTitle,
      draft.pageVersion,
      JSON.stringify(draft.notes),
      actor,
      toSqlTime(now),
    )
    .execute();
  const sameText = sameSentences(await readSentences(pageId), draft.sentences);
  await saveSentences(pageId, draft.sentences);
  const textOf = new Map(draft.sentences.map(({ sid, text }) => [sid, text]));
  for (const threat of draft.threats) {
    await upsertThreat(pageId, threat, textOf, draft.pageVersion);
  }
  // A draft never finds the threats people added, so they stay current.
  // shortcut: their quotes are not rechecked here; the card's source
  // highlight already shows when a quoted sentence has changed.
  await sql
    .prepare(
      "UPDATE threat SET last_seen_version = ? WHERE page_id = ? AND origin = 'person'",
    )
    .bindParams(draft.pageVersion, pageId)
    .execute();
  // The rule pack never finds AI threats, and the AI pass isn't run again
  // for the same text, so on the same sentences (a formatting-only edit)
  // unreviewed AI threats move to the new version rather than be dropped.
  // A pass that does run (a new title) still replaces them as it finishes.
  if (sameText) {
    await sql
      .prepare(
        `UPDATE threat SET last_seen_version = ?
         WHERE page_id = ? AND origin = 'ai' AND status = 'draft'`,
      )
      .bindParams(draft.pageVersion, pageId)
      .execute();
  }
  await sql
    .prepare(
      "DELETE FROM threat WHERE page_id = ? AND status = 'draft' AND last_seen_version <> ?",
    )
    .bindParams(pageId, draft.pageVersion)
    .execute();
}

/**
 * Keeps threats current across a new page version without drafting them
 * again, as the second look does for threats on parts that didn't change.
 * Only their version and sentence ids move, since sentence ids follow
 * page order; their text, review and quotes stay. Call it before
 * saveDraft for the same version, so the draft doesn't drop them.
 *
 * @param pageId The Confluence content id.
 * @param threats Each threat's id and its sentence ids in the new version.
 * @param pageVersion The new page version.
 */
export function carryForward(
  pageId: string,
  threats: readonly { id: string; source: readonly string[] }[],
  pageVersion: number,
): Promise<void> {
  return withSchema(async () => {
    for (const { id, source } of threats) {
      await sql
        .prepare(
          `UPDATE threat SET last_seen_version = ?, source_sids = ?
           WHERE page_id = ? AND threat_id = ?`,
        )
        .bindParams(pageVersion, JSON.stringify(source), pageId, id)
        .execute();
    }
  });
}

/**
 * Saves one drafted threat. A threat a draft finds again keeps its review;
 * its text, severity and sources are refreshed only while it is a draft.
 * Once a person edited, accepted or dismissed it, the text they reviewed,
 * and the sources it quotes, stay, so a later pass can't change what
 * they decided on.
 *
 * @param pageId The Confluence content id.
 * @param threat The drafted threat.
 * @param textOf The text of each page sentence by id, for its quotes.
 * @param pageVersion The page version the draft was made from.
 */
export async function upsertThreat(
  pageId: string,
  threat: Threat,
  textOf: ReadonlyMap<string, string>,
  pageVersion: number,
): Promise<void> {
  await sql
    .prepare(
      `INSERT INTO threat (page_id, threat_id, stride, severity, source_sids,
         body, origin, status, last_seen_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?)
       ON DUPLICATE KEY UPDATE
         stride = IF(status IN ('edited', 'accepted', 'dismissed'),
           stride, VALUES(stride)),
         severity = IF(status IN ('edited', 'accepted', 'dismissed'),
           severity, VALUES(severity)),
         source_sids = IF(status IN ('edited', 'accepted', 'dismissed'),
           source_sids, VALUES(source_sids)),
         body = IF(status IN ('edited', 'accepted', 'dismissed'),
           body, VALUES(body)),
         last_seen_version = VALUES(last_seen_version)`,
    )
    .bindParams(
      pageId,
      threat.id,
      threat.stride,
      threat.severity,
      JSON.stringify(threat.source),
      JSON.stringify(toBody(threat, textOf)),
      threat.origin,
      pageVersion,
    )
    .execute();
}

/**
 * Loads the sentences saved with a page's latest draft.
 *
 * @param pageId The Confluence content id.
 * @returns The sentences in page order.
 */
export function loadSentences(pageId: string): Promise<Sentence[]> {
  return withSchema(() => readSentences(pageId));
}

async function readSentences(pageId: string): Promise<Sentence[]> {
  const result = await sql
    .prepare<Sentence>(
      "SELECT sid, text FROM sentence WHERE page_id = ? ORDER BY position",
    )
    .bindParams(pageId)
    .execute();
  return result.rows.map(({ sid, text }) => ({ sid, text }));
}

function sameSentences(
  a: readonly Sentence[],
  b: readonly Sentence[],
): boolean {
  return (
    a.length === b.length &&
    a.every(({ sid, text }, i) => {
      const other = b[i];
      return other?.sid === sid && other.text === text;
    })
  );
}

async function saveSentences(
  pageId: string,
  sentences: readonly Sentence[],
): Promise<void> {
  await sql
    .prepare("DELETE FROM sentence WHERE page_id = ?")
    .bindParams(pageId)
    .execute();
  for (let start = 0; start < sentences.length; start += SENTENCE_BATCH) {
    const batch = sentences.slice(start, start + SENTENCE_BATCH);
    await sql
      .prepare(
        `INSERT INTO sentence (page_id, position, sid, text) VALUES ${batch
          .map(() => "(?, ?, ?, ?)")
          .join(", ")}`,
      )
      .bindParams(
        ...batch.flatMap(({ sid, text }, i) => [pageId, start + i, sid, text]),
      )
      .execute();
  }
}

/**
 * Loads the saved draft for a page, with its reviews.
 *
 * @param pageId The Confluence content id.
 * @returns The draft, or null when the page has none.
 */
export function loadDraft(pageId: string): Promise<SavedDraft | null> {
  return withSchema(() => readDraft(pageId));
}

async function readDraft(pageId: string): Promise<SavedDraft | null> {
  const models = await sql
    .prepare<ModelRow>(
      "SELECT page_title, page_version, notes, created_at FROM model WHERE page_id = ?",
    )
    .bindParams(pageId)
    .execute();
  const model = models.rows[0];
  if (model === undefined) {
    return null;
  }
  const threats = await sql
    .prepare<ThreatRow>(
      `SELECT threat_id, stride, severity, source_sids, body, origin, status,
         dismiss_reason, reviewed_by, reviewed_at, reviewed_zone,
         last_seen_version
       FROM threat WHERE page_id = ?`,
    )
    .bindParams(pageId)
    .execute();
  const pageVersion = Number(model.page_version);
  const stories = await loadStories(pageId);
  const draftedAt = fromSqlTime(model.created_at ?? null);
  return {
    pageTitle: model.page_title,
    pageVersion,
    ...(draftedAt === null ? {} : { draftedAt }),
    notes: JSON.parse(model.notes) as string[],
    threats: threats.rows
      .map((row) =>
        toReviewedThreat(row, pageVersion, stories.get(row.threat_id) ?? null),
      )
      .sort(byCurrentThenSeverity),
  };
}

/**
 * Turns a stored row back into a threat with its review.
 *
 * @param row The threat row.
 * @param pageVersion The page version of the latest draft.
 * @param story The story created for it, if any.
 * @returns The threat.
 */
export function toReviewedThreat(
  row: ThreatRow,
  pageVersion: number,
  story: Story | null = null,
): ReviewedThreat {
  const body = JSON.parse(row.body) as ThreatBody;
  return {
    id: row.threat_id,
    stride: row.stride,
    severity: row.severity,
    source: JSON.parse(row.source_sids) as string[],
    origin: row.origin,
    ...body,
    review: {
      status: row.status,
      dismissReason: row.dismiss_reason,
      reviewedBy: row.reviewed_by,
      reviewedAt: fromSqlTime(row.reviewed_at),
      reviewedZone: row.reviewed_zone ?? null,
    },
    current: Number(row.last_seen_version) === pageVersion,
    story,
    bodyHash: bodyHash(row),
  };
}

/**
 * Hashes the text of a stored threat as a reviewer sees it: its letter,
 * severity and body, which holds its quotes. Sentence ids are left out,
 * since they move with page order when the text doesn't change.
 *
 * @param row The threat row.
 * @returns The SHA-256 of the text, in hex.
 */
export function bodyHash(
  row: Pick<ThreatRow, "stride" | "severity" | "body">,
): string {
  return createHash("sha256")
    .update(`${row.stride}\n${row.severity}\n${row.body}`)
    .digest("hex");
}

function toBody(
  threat: Threat,
  textOf: ReadonlyMap<string, string>,
): ThreatBody {
  const {
    part,
    title,
    attackStory,
    likelihood,
    impact,
    mitigation,
    acceptanceCriteria,
  } = threat;
  return {
    part,
    title,
    attackStory,
    likelihood,
    impact,
    mitigation,
    acceptanceCriteria,
    quotes: threat.source.map((sid) => textOf.get(sid) ?? ""),
  };
}

function byCurrentThenSeverity(a: ReviewedThreat, b: ReviewedThreat): number {
  if (a.current !== b.current) {
    return a.current ? -1 : 1;
  }
  return bySeverity(a.severity, b.severity) || a.id.localeCompare(b.id);
}
