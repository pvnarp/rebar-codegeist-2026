import { sql } from "@forge/sql";
import type {
  EditRequest,
  ReviewRequest,
  Threat,
  ThreatStatus,
  ThreatText,
} from "../api/types";
import { bodyHash, type ThreatRow } from "./drafts";
import { withSchema } from "./schema";
import { toSqlTime } from "./time";

/** The status each decision leads to. */
export const STATUS_AFTER: Record<ReviewRequest["decision"], ThreatStatus> = {
  accept: "accepted",
  dismiss: "dismissed",
  reopen: "draft",
};

/**
 * How saving a review went: saved, no such threat, or an accept of text
 * that has changed since the reviewer loaded it.
 */
export type ReviewResult = "saved" | "missing" | "changed";

/** The threat columns a review reads before it records the decision. */
type ReviewRow = { status: ThreatStatus } & Pick<
  ThreatRow,
  "stride" | "severity" | "body"
>;

/**
 * Records a person's decision on one threat: appends an event row, so
 * the history of every decision is kept, then updates the threat. An
 * accept is refused when the stored text no longer has the hash the
 * reviewer saw.
 *
 * @param pageId The Confluence content id.
 * @param request The decision.
 * @param actor Account id of the reviewer.
 * @param now The time of the decision.
 * @returns How it went.
 */
export function saveReview(
  pageId: string,
  request: ReviewRequest,
  actor: string,
  now: Date,
): Promise<ReviewResult> {
  return withSchema(() => writeReview(pageId, request, actor, now));
}

async function writeReview(
  pageId: string,
  request: ReviewRequest,
  actor: string,
  now: Date,
): Promise<ReviewResult> {
  const found = await sql
    .prepare<ReviewRow>(
      `SELECT status, stride, severity, body FROM threat
       WHERE page_id = ? AND threat_id = ?`,
    )
    .bindParams(pageId, request.threatId)
    .execute();
  const row = found.rows[0];
  if (row === undefined) {
    return "missing";
  }
  // shortcut: checked before the update, not inside it; Forge SQL has no
  // transaction here, so a pass landing between the two can still slip
  // in. Move the hash into the UPDATE's WHERE if that ever matters.
  if (request.decision === "accept" && bodyHash(row) !== request.bodyHash) {
    return "changed";
  }
  const before = row.status;
  // Accepting an edited threat keeps it edited, so a redraft keeps the
  // person's text. Reopen still sends it back to draft.
  const after =
    before === "edited" && request.decision === "accept"
      ? "edited"
      : STATUS_AFTER[request.decision];
  const reason = request.decision === "dismiss" ? request.reason : null;
  const reviewed = after === "draft" ? null : actor;
  const at = toSqlTime(now);
  await sql
    .prepare(
      `INSERT INTO event (page_id, threat_id, actor, action, before_status,
         after_status, reason, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bindParams(
      pageId,
      request.threatId,
      actor,
      request.decision,
      before,
      after,
      reason,
      at,
    )
    .execute();
  await sql
    .prepare(
      `UPDATE threat SET status = ?, dismiss_reason = ?, reviewed_by = ?,
         reviewed_at = ?, reviewed_zone = ? WHERE page_id = ? AND threat_id = ?`,
    )
    .bindParams(
      after,
      reason,
      reviewed,
      reviewed === null ? null : at,
      reviewed === null ? null : (request.timeZone ?? null),
      pageId,
      request.threatId,
    )
    .execute();
  return "saved";
}

/** How saving an edit went. */
export type EditResult = "saved" | "missing" | "dismissed" | "has_story";

/** The threat columns an edit reads before it changes the text. */
interface EditRow {
  status: ThreatStatus;
  body: string;
  issue_id: string | null;
}

/**
 * Saves a person's new text for one threat and marks it edited. The text
 * before and after goes in the event row, so the history keeps both. A
 * dismissed threat must be reopened first, and a threat with a story is
 * edited in Jira, since the story already carries its text.
 *
 * @param pageId The Confluence content id.
 * @param request The new text.
 * @param actor Account id of the reviewer.
 * @param now The time of the edit.
 * @returns How it went.
 */
export function saveEdit(
  pageId: string,
  request: EditRequest,
  actor: string,
  now: Date,
): Promise<EditResult> {
  return withSchema(() => writeEdit(pageId, request, actor, now));
}

async function writeEdit(
  pageId: string,
  request: EditRequest,
  actor: string,
  now: Date,
): Promise<EditResult> {
  const found = await sql
    .prepare<EditRow>(
      `SELECT t.status, t.body, s.issue_id FROM threat t
       LEFT JOIN story s ON s.page_id = t.page_id AND s.threat_id = t.threat_id
       WHERE t.page_id = ? AND t.threat_id = ?`,
    )
    .bindParams(pageId, request.threatId)
    .execute();
  const row = found.rows[0];
  if (row === undefined) {
    return "missing";
  }
  if (row.status === "dismissed") {
    return "dismissed";
  }
  if (row.issue_id !== null) {
    return "has_story";
  }
  const body = JSON.parse(row.body) as Record<string, unknown>;
  const { title, attackStory, mitigation, acceptanceCriteria } = request;
  const after: ThreatText = {
    title,
    attackStory,
    mitigation,
    acceptanceCriteria,
  };
  const before = {
    title: body.title,
    attackStory: body.attackStory,
    mitigation: body.mitigation,
    acceptanceCriteria: body.acceptanceCriteria,
  };
  const at = toSqlTime(now);
  await sql
    .prepare(
      `INSERT INTO event (page_id, threat_id, actor, action, before_status,
         after_status, reason, at, before_text, after_text)
       VALUES (?, ?, ?, 'edit', ?, 'edited', NULL, ?, ?, ?)`,
    )
    .bindParams(
      pageId,
      request.threatId,
      actor,
      row.status,
      at,
      JSON.stringify(before),
      JSON.stringify(after),
    )
    .execute();
  await sql
    .prepare(
      `UPDATE threat SET status = 'edited', body = ?, dismiss_reason = NULL,
         reviewed_by = ?, reviewed_at = ?, reviewed_zone = ?
       WHERE page_id = ? AND threat_id = ?`,
    )
    .bindParams(
      JSON.stringify({ ...body, ...after }),
      actor,
      at,
      request.timeZone ?? null,
      pageId,
      request.threatId,
    )
    .execute();
  return "saved";
}

/**
 * Saves a threat a person added, as accepted by them: they wrote it, so
 * it has been reviewed. It quotes its source sentences as the latest
 * draft read them, and logs an event with its text.
 *
 * @param pageId The Confluence content id.
 * @param threat The threat, with origin person.
 * @param quotes The text of each source sentence.
 * @param pageVersion The page version of the latest draft.
 * @param actor Account id of the reviewer.
 * @param now The time it was added.
 * @param timeZone The reviewer's checked zone, or null when unknown.
 */
export function saveAddedThreat(
  pageId: string,
  threat: Threat,
  quotes: readonly string[],
  pageVersion: number,
  actor: string,
  now: Date,
  timeZone: string | null = null,
): Promise<void> {
  return withSchema(async () => {
    const at = toSqlTime(now);
    const {
      part,
      title,
      attackStory,
      likelihood,
      impact,
      mitigation,
      acceptanceCriteria,
    } = threat;
    const text: ThreatText = {
      title,
      attackStory,
      mitigation,
      acceptanceCriteria,
    };
    await sql
      .prepare(
        `INSERT INTO event (page_id, threat_id, actor, action, before_status,
           after_status, reason, at, before_text, after_text)
         VALUES (?, ?, ?, 'add', 'none', 'accepted', NULL, ?, NULL, ?)`,
      )
      .bindParams(pageId, threat.id, actor, at, JSON.stringify(text))
      .execute();
    await sql
      .prepare(
        `INSERT INTO threat (page_id, threat_id, stride, severity, source_sids,
           body, origin, status, reviewed_by, reviewed_at, reviewed_zone,
           last_seen_version)
         VALUES (?, ?, ?, ?, ?, ?, 'person', 'accepted', ?, ?, ?, ?)`,
      )
      .bindParams(
        pageId,
        threat.id,
        threat.stride,
        threat.severity,
        JSON.stringify(threat.source),
        JSON.stringify({
          part,
          title,
          attackStory,
          likelihood,
          impact,
          mitigation,
          acceptanceCriteria,
          quotes,
        }),
        actor,
        at,
        timeZone,
        pageVersion,
      )
      .execute();
  });
}
