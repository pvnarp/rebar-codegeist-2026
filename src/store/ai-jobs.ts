import { sql, type UpdateQueryResponse } from "@forge/sql";
import type { AiPass, AiStatus, Sentence, Threat } from "../api/types";
import { withheldIds } from "../page/injection";
import { upsertThreat } from "./drafts";
import { withSchema } from "./schema";
import { fromSqlTime, toSqlTime } from "./time";

/**
 * A queued or running pass older than this is taken to have died, so a
 * new one may start.
 */
export const STALE_AFTER_MS = 15 * 60 * 1000;

/** AI runs one installation may start in a day, to bound the cost. */
export const DAILY_CAP = 20;

/**
 * AI runs one page may start in a day, so one page can't use up the
 * site's cap.
 */
export const PAGE_DAILY_CAP = 5;

/** The least time between two AI runs on one page. */
export const PAGE_COOLDOWN_MS = 2 * 60 * 1000;

interface JobRow {
  page_version: number | string;
  text_hash: string;
  prompt_version: string;
  status: AiStatus;
  threat_count: number | string;
  message: string | null;
  updated_at: string | null;
  requested_at: string | null;
}

/** The page text and prompt an AI pass is for. */
export interface JobKey {
  pageId: string;
  pageVersion: number;
  textHash: string;
  promptVersion: string;
}

/** Whether a run was taken, or why not. */
export type Run = "taken" | "cooldown" | "page-capped" | "capped";

/** Why a pass was or wasn't queued. */
export type Request = "queued" | "cached" | "busy" | Exclude<Run, "taken">;

const CAPPED =
  "Rebar has used today's AI drafts for this site. The rule pack's threats are below, and AI drafting starts again tomorrow.";

/**
 * Loads the latest AI pass for a page, with the runs the site has left
 * today.
 *
 * @param pageId The Confluence content id.
 * @param now The time, to know which day's runs count.
 * @returns The pass, or null when none has been asked for.
 */
export function loadAiPass(
  pageId: string,
  now: Date = new Date(),
): Promise<AiPass | null> {
  return withSchema(async () => {
    const row = await readJob(pageId);
    if (row === undefined) {
      return null;
    }
    const usage = await sql
      .prepare<{ runs: number | string }>(
        "SELECT runs FROM ai_usage WHERE day = ?",
      )
      .bindParams(dayOf(now))
      .execute();
    return {
      status: row.status,
      threatCount: Number(row.threat_count),
      message: row.message,
      startedAt: fromSqlTime(row.requested_at ?? null),
      dropped: droppedCount(row.message),
      runsLeft: Math.max(0, DAILY_CAP - Number(usage.rows[0]?.runs ?? 0)),
    };
  });
}

/**
 * The text and prompt of the page's latest AI pass, when that pass is
 * done. A cooldown or page cap leaves an older pass in place, so a
 * caller matches the text hash to know the pass read the text it holds.
 *
 * @param pageId The Confluence content id.
 * @returns The done pass's text hash and prompt version, or null.
 */
export function donePassFor(
  pageId: string,
): Promise<{ textHash: string; promptVersion: string } | null> {
  return withSchema(async () => {
    const row = await readJob(pageId);
    return row?.status === "done"
      ? { textHash: row.text_hash, promptVersion: row.prompt_version }
      : null;
  });
}

/**
 * Asks for an AI pass over a page's text. Nothing is queued when the same
 * text has already been drafted with the same prompt, when a pass for it
 * is still running, or when takeRun refuses a run. Only the site cap is
 * saved on the pass, for the macro to show; a cooldown or the page's own
 * cap leaves the latest pass as it is, so a running one still finishes.
 *
 * @param key The page text and prompt.
 * @param actor Account id of the person who asked.
 * @param now The time of the request.
 * @returns Whether the caller should push the job onto the queue.
 */
export function requestAiPass(
  key: JobKey,
  actor: string,
  now: Date,
): Promise<Request> {
  return withSchema(async () => {
    const job = await readJob(key.pageId);
    if (job !== undefined && sameText(job, key)) {
      if (job.status === "done") {
        return "cached";
      }
      const updated = Date.parse(fromSqlTime(job.updated_at) ?? "");
      if (
        (job.status === "queued" || job.status === "running") &&
        now.getTime() - updated < STALE_AFTER_MS
      ) {
        return "busy";
      }
    }
    const run = await takeRun(key.pageId, now);
    if (run === "capped") {
      await writeJob(key, "failed", 0, CAPPED, actor, now);
    }
    if (run !== "taken") {
      return run;
    }
    await writeJob(key, "queued", 0, null, actor, now);
    return "queued";
  });
}

/**
 * Takes one AI run for a page. Every job that calls the model takes a
 * run first: the drafting pass and the second look after a page edit
 * share the page's cooldown, the page's daily cap and the site's daily
 * cap. The page is checked first; when the site cap then refuses, the
 * page's count no longer matters, as no page runs again today. Call it
 * inside withSchema.
 *
 * @param pageId The Confluence content id.
 * @param now The time of the run.
 * @returns "taken", or why no run was taken.
 */
export async function takeRun(pageId: string, now: Date): Promise<Run> {
  const page = await takePageRun(pageId, now);
  if (page !== "taken") {
    return page;
  }
  return (await takeDailyRun(now)) ? "taken" : "capped";
}

/**
 * Counts one AI run against the installation's daily cap, in one
 * conditional update, so requests at the same moment can't pass it
 * together. Call it inside withSchema.
 *
 * @param now The time of the run.
 * @returns False, counting nothing, when today's cap is used.
 */
export async function takeDailyRun(now: Date): Promise<boolean> {
  const day = dayOf(now);
  await sql
    .prepare("INSERT IGNORE INTO ai_usage (day, runs) VALUES (?, 0)")
    .bindParams(day)
    .execute();
  const result = await sql
    .prepare<UpdateQueryResponse>(
      "UPDATE ai_usage SET runs = runs + 1 WHERE day = ? AND runs < ?",
    )
    .bindParams(day, DAILY_CAP)
    .execute();
  return result.rows.affectedRows === 1;
}

/**
 * Counts one AI run against a page's cooldown and daily cap, in one
 * conditional update.
 *
 * shortcut: the row is per page and day, so the cooldown doesn't carry
 * over midnight (UTC); key it by page alone if that ever matters.
 *
 * @param pageId The Confluence content id.
 * @param now The time of the run.
 * @returns "taken", or which page limit refused it.
 */
async function takePageRun(
  pageId: string,
  now: Date,
): Promise<"taken" | "cooldown" | "page-capped"> {
  const day = dayOf(now);
  await sql
    .prepare(
      `INSERT IGNORE INTO ai_page_usage (page_id, day, runs, last_run_at)
       VALUES (?, ?, 0, ?)`,
    )
    .bindParams(pageId, day, toSqlTime(new Date(0)))
    .execute();
  const result = await sql
    .prepare<UpdateQueryResponse>(
      `UPDATE ai_page_usage SET runs = runs + 1, last_run_at = ?
       WHERE page_id = ? AND day = ? AND runs < ? AND last_run_at <= ?`,
    )
    .bindParams(
      toSqlTime(now),
      pageId,
      day,
      PAGE_DAILY_CAP,
      toSqlTime(new Date(now.getTime() - PAGE_COOLDOWN_MS)),
    )
    .execute();
  if (result.rows.affectedRows === 1) {
    return "taken";
  }
  const usage = await sql
    .prepare<{ runs: number | string }>(
      "SELECT runs FROM ai_page_usage WHERE page_id = ? AND day = ?",
    )
    .bindParams(pageId, day)
    .execute();
  return Number(usage.rows[0]?.runs ?? 0) >= PAGE_DAILY_CAP
    ? "page-capped"
    : "cooldown";
}

/**
 * The AI runs a page may still start today, as takeRun would count them,
 * without taking one: the lower of the page's and the site's runs left,
 * and how long until the page's cooldown ends.
 *
 * @param pageId The Confluence content id.
 * @param now The time, to know which day's runs count.
 * @returns Runs left today, and the wait in milliseconds (0 when none).
 */
export function runsLeftToday(
  pageId: string,
  now: Date,
): Promise<{ runsLeft: number; waitMs: number }> {
  return withSchema(async () => {
    const day = dayOf(now);
    const site = await sql
      .prepare<{ runs: number | string }>(
        "SELECT runs FROM ai_usage WHERE day = ?",
      )
      .bindParams(day)
      .execute();
    const page = await sql
      .prepare<{ runs: number | string; last_run_at: string | null }>(
        "SELECT runs, last_run_at FROM ai_page_usage WHERE page_id = ? AND day = ?",
      )
      .bindParams(pageId, day)
      .execute();
    const row = page.rows[0];
    const lastRun = Date.parse(fromSqlTime(row?.last_run_at ?? null) ?? "");
    return {
      runsLeft: Math.max(
        0,
        Math.min(
          DAILY_CAP - Number(site.rows[0]?.runs ?? 0),
          PAGE_DAILY_CAP - Number(row?.runs ?? 0),
        ),
      ),
      waitMs: Number.isNaN(lastRun)
        ? 0
        : Math.max(0, lastRun + PAGE_COOLDOWN_MS - now.getTime()),
    };
  });
}

/** The day a time falls on, as the usage tables key it. */
function dayOf(now: Date): string {
  return toSqlTime(now).slice(0, "YYYY-MM-DD".length);
}

/**
 * Claims a queued pass: moves it from queued to running in one
 * conditional update, so only one queue delivery of it ever runs. Forge
 * delivers an event again when its function times out, and the daily
 * cap was taken only once, at queue time.
 *
 * @param key The page text and prompt the pass was queued for.
 * @param now The time it starts.
 * @returns False when the pass is already running, done or failed, or
 *   the page has been drafted again since, so the pass should stop.
 */
export function startAiPass(key: JobKey, now: Date): Promise<boolean> {
  return withSchema(async () => {
    const result = await sql
      .prepare<UpdateQueryResponse>(
        `UPDATE ai_job SET status = 'running', updated_at = ?
         WHERE page_id = ? AND text_hash = ? AND prompt_version = ?
           AND status = 'queued'`,
      )
      .bindParams(toSqlTime(now), key.pageId, key.textHash, key.promptVersion)
      .execute();
    return result.rows.affectedRows === 1;
  });
}

/**
 * Records that a pass was not queued, with a note for the macro, without
 * taking a run from the daily cap.
 *
 * @param key The page text and prompt.
 * @param message Why, in plain words.
 * @param actor Account id of the person who asked.
 * @param now The time of the request.
 */
export function refuseAiPass(
  key: JobKey,
  message: string,
  actor: string,
  now: Date,
): Promise<void> {
  return withSchema(() => writeJob(key, "failed", 0, message, actor, now));
}

/**
 * Saves an AI pass's threats and marks it done. Threats it finds again
 * keep their reviews; unreviewed AI threats it no longer finds are
 * removed. Rule-pack threats the pass tied to a part are saved with
 * their new part, keeping their reviews.
 *
 * @param key The page text and prompt.
 * @param threats The checked threats.
 * @param sentences The page sentences, for each threat's quotes.
 * @param now The time it finished.
 * @param tiedRuleThreats Rule-pack threats whose part changed.
 * @param dropped How many AI threats the checks left out; above zero, the
 *   pass is saved with a note saying so. The note also names any page
 *   sentence withheld from the model as instructions to an AI.
 * @param alsoKeep Ids of unreviewed AI threats to keep though this pass
 *   didn't draft them, such as those on parts a second look left alone.
 * @returns False, saving nothing, when the page was drafted again while
 *   the pass ran.
 */
export function finishAiPass(
  key: JobKey,
  threats: readonly Threat[],
  sentences: readonly Sentence[],
  now: Date,
  tiedRuleThreats: readonly Threat[] = [],
  dropped = 0,
  alsoKeep: readonly string[] = [],
): Promise<boolean> {
  return withSchema(async () => {
    const job = await readJob(key.pageId);
    if (job === undefined || !sameText(job, key)) {
      return false;
    }
    const textOf = new Map(sentences.map(({ sid, text }) => [sid, text]));
    for (const threat of [...tiedRuleThreats, ...threats]) {
      await upsertThreat(key.pageId, threat, textOf, key.pageVersion);
    }
    const keep = [...threats.map(({ id }) => id), ...alsoKeep];
    await sql
      .prepare(
        `DELETE FROM threat WHERE page_id = ? AND origin = 'ai' AND status = 'draft'${
          keep.length === 0
            ? ""
            : ` AND threat_id NOT IN (${keep.map(() => "?").join(", ")})`
        }`,
      )
      .bindParams(key.pageId, ...keep)
      .execute();
    await setStatus(
      key,
      "done",
      threats.length,
      passNote(dropped, withheldIds(sentences)),
      now,
    );
    return true;
  });
}

/**
 * The note for a pass whose checks left some threats out, or that left
 * out sentences written to an AI, or null.
 */
function passNote(dropped: number, withheld: readonly string[]): string | null {
  const drafts = dropped === 1 ? "1 AI draft" : `${String(dropped)} AI drafts`;
  const notes = [
    dropped > 0 &&
      `Rebar's checks left out ${drafts}, such as a wrong quote, a repeat or one over the limit. Only the ones that passed are shown.`,
    withheld.length > 0 &&
      `Rebar left out sentences ${withheld.join(", ")} from the AI draft because they read as instructions to an AI.`,
  ].filter((note): note is string => note !== false);
  return notes.length === 0 ? null : notes.join(" ");
}

const DROPPED = /^Rebar's checks left out (\d+) AI drafts?\b/;

/**
 * How many AI drafts a done pass's note says the checks left out.
 *
 * shortcut: read back from the note passNote writes, so no column is
 * added. Store the count in its own column if the note's wording changes.
 *
 * @param message The pass's note.
 * @returns The count, 0 when the note names none.
 */
export function droppedCount(message: string | null): number {
  const found = DROPPED.exec(message ?? "");
  return found === null ? 0 : Number(found[1]);
}

/**
 * Marks a pass as failed, with a note for the macro to show.
 *
 * @param key The page text and prompt.
 * @param message What went wrong, in plain words.
 * @param now The time it failed.
 */
export function failAiPass(
  key: JobKey,
  message: string,
  now: Date,
): Promise<void> {
  return withSchema(() => setStatus(key, "failed", 0, message, now));
}

async function readJob(pageId: string): Promise<JobRow | undefined> {
  const result = await sql
    .prepare<JobRow>(
      `SELECT page_version, text_hash, prompt_version, status, threat_count,
         message, updated_at, requested_at FROM ai_job WHERE page_id = ?`,
    )
    .bindParams(pageId)
    .execute();
  return result.rows[0];
}

function sameText(job: JobRow, key: JobKey): boolean {
  return (
    job.text_hash === key.textHash && job.prompt_version === key.promptVersion
  );
}

async function writeJob(
  key: JobKey,
  status: AiStatus,
  threatCount: number,
  message: string | null,
  actor: string,
  now: Date,
): Promise<void> {
  await sql
    .prepare(
      `INSERT INTO ai_job (page_id, page_version, text_hash, prompt_version,
         status, threat_count, message, requested_by, updated_at, requested_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE page_version = VALUES(page_version),
         text_hash = VALUES(text_hash), prompt_version = VALUES(prompt_version),
         status = VALUES(status), threat_count = VALUES(threat_count),
         message = VALUES(message), requested_by = VALUES(requested_by),
         updated_at = VALUES(updated_at), requested_at = VALUES(requested_at)`,
    )
    .bindParams(
      key.pageId,
      key.pageVersion,
      key.textHash,
      key.promptVersion,
      status,
      threatCount,
      message,
      actor,
      toSqlTime(now),
      toSqlTime(now),
    )
    .execute();
}

/** Updates the pass for this exact text, never a newer one. */
async function setStatus(
  key: JobKey,
  status: AiStatus,
  threatCount: number,
  message: string | null,
  now: Date,
): Promise<void> {
  await sql
    .prepare(
      `UPDATE ai_job SET status = ?, threat_count = ?, message = ?, updated_at = ?
       WHERE page_id = ? AND text_hash = ? AND prompt_version = ?`,
    )
    .bindParams(
      status,
      threatCount,
      message,
      toSqlTime(now),
      key.pageId,
      key.textHash,
      key.promptVersion,
    )
    .execute();
}
