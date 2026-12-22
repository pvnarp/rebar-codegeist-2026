import { Queue } from "@forge/events";
import type { Draft } from "../api/types";
import { runChangedPass } from "../drift/changed-pass";
import { runExtraction } from "../extract/job";
import { draftParts, tieToModel } from "../extract/parts";
import {
  failAiPass,
  finishAiPass,
  refuseAiPass,
  requestAiPass,
  startAiPass,
  type JobKey,
  type Request,
} from "../store/ai-jobs";
import { loadDraft, loadSentences } from "../store/drafts";
import { withCostLog } from "./ai-cost";
import { AI_OFF, isAiOff } from "./ai-off";
import { draftPartsWithAi, draftWithAi } from "./ai-pass";
import {
  CHANGED_VERSION,
  isChangedPass,
  passVersion,
  sentencesFor,
  type SectionRange,
} from "./pass-version";
import { textHash } from "./text-hash";

export {
  CHANGED_VERSION,
  passVersion,
  sentencesFor,
  textHash,
  type SectionRange,
};

/** The queue the AI passes run from; the manifest names the same key. */
export const AI_QUEUE = "ai-draft";

/**
 * A slow, out-of-quota or failed model call is never retried on its own
 * (Pavan, 2026-12-09): the pass is skipped and this note shows instead.
 */
const FAILED =
  "AI pass skipped: the AI draft didn't finish, so only the rule pack's threats are shown. Redraft open threats to retry.";
const TOO_LONG =
  "This page is too long for an AI draft, so only the rule pack's threats are shown.";

/**
 * The most sentence text, in characters, one AI pass reads. The pass
 * makes up to four model calls in a row inside the ai-draft function's
 * 300 s limit (manifest.yml); a timed-out run is delivered again, so a
 * longer page is drafted by the rule pack only.
 */
export const MAX_AI_CHARS = 60_000;

const UNCHECKED =
  "The AI's answer didn't pass Rebar's checks, so only the rule pack's threats are shown. Redraft open threats to retry.";

function failureMessage(error: unknown): string {
  if (isAiOff(error)) {
    return AI_OFF;
  }
  return error instanceof TypeError ? UNCHECKED : FAILED;
}

/**
 * Asks for an AI pass over a draft that was just saved, and queues it
 * unless the text is over MAX_AI_CHARS, the same text was drafted
 * already, a pass is running, or the daily cap is used. A failure to
 * queue never fails the draft itself.
 *
 * @param pageId The Confluence content id.
 * @param draft The rule-pack draft just saved.
 * @param actor Account id of the person who drafted.
 * @param now The time of the draft.
 * @param queue The queue to push to.
 * @param section The section to model, or null for the whole page.
 * @param promptVersion The pass's version, which the section sets
 *   unless given, such as CHANGED_VERSION for a second look.
 * @returns What happened to the request.
 */
export async function queueAiPass(
  pageId: string,
  draft: Draft,
  actor: string,
  now: Date,
  queue: Pick<Queue, "push"> = new Queue({ key: AI_QUEUE }),
  section: SectionRange | null = null,
  promptVersion: string = passVersion(section),
): Promise<Request | "skipped" | "too-long"> {
  if (draft.sentences.length === 0) {
    return "skipped";
  }
  const key: JobKey = {
    pageId,
    pageVersion: draft.pageVersion,
    textHash: textHash(draft),
    promptVersion,
  };
  const read = sentencesFor(promptVersion, draft.sentences) ?? draft.sentences;
  if (read.reduce((sum, { text }) => sum + text.length, 0) > MAX_AI_CHARS) {
    await refuseAiPass(key, TOO_LONG, actor, now);
    return "too-long";
  }
  const request = await requestAiPass(key, actor, now);
  if (request === "queued") {
    try {
      await queue.push({ body: { ...key } });
    } catch (error) {
      console.error(`Queuing the AI pass for page ${pageId} failed`, error);
      await failAiPass(key, FAILED, now);
    }
  }
  return request;
}

/**
 * Runs one AI pass from the queue. The extraction pass first draws and
 * saves the system model from the page sentences saved with the
 * rule-pack draft (or from one section of them). With a model, threats
 * are drafted part by part, and the rule pack's threats are tied to the
 * parts too, so every threat pins to its box; without one, threats are
 * drafted over the whole text as before. One pass of the daily cap pays
 * for both model calls. It runs as the app, but only reads what the
 * store already holds for the page, never the page itself. Failures are
 * recorded for the macro to show and never rethrown, so a bad answer
 * isn't paid for again by an automatic retry. Each pass that starts logs
 * one cost line: the tokens of every model call and the total in dollars.
 *
 * @param event The queue event, not yet checked.
 * @param now The clock.
 */
export async function runAiPass(
  event: { body?: unknown },
  now: () => Date = () => new Date(),
): Promise<void> {
  const key = parseKey(event.body);
  if (key === null) {
    console.error("An AI pass event had no usable body");
    return;
  }
  if (!(await startAiPass(key, now()))) {
    console.info(`Skipped an old AI pass for page ${key.pageId}`);
    return;
  }
  await withCostLog(key.pageId, async () => {
    try {
      const [draft, pageSentences] = await Promise.all([
        loadDraft(key.pageId),
        loadSentences(key.pageId),
      ]);
      const sentences = sentencesFor(key.promptVersion, pageSentences);
      if (draft?.pageVersion !== key.pageVersion || sentences === null) {
        await failAiPass(key, FAILED, now());
        return;
      }
      if (isChangedPass(key.promptVersion)) {
        await runChangedPass(key, draft, pageSentences, now);
        return;
      }
      const ruleThreats = draft.threats.filter(
        ({ origin, current }) => origin === "rule" && current,
      );
      const model = await runExtraction(key, draft.pageTitle, sentences, now);
      const parts = model === null ? [] : draftParts(model);
      const result =
        parts.length === 0
          ? await draftWithAi(draft.pageTitle, sentences, ruleThreats)
          : await draftPartsWithAi(
              draft.pageTitle,
              sentences,
              parts,
              ruleThreats,
            );
      const tied = model === null ? [] : tieToModel(ruleThreats, model);
      console.info(
        `AI pass for page ${key.pageId}: ${String(result.threats.length)} kept, ${String(result.dropped)} dropped, ${String(parts.length)} parts`,
      );
      await finishAiPass(
        key,
        result.threats,
        pageSentences,
        now(),
        tied.filter((threat, i) => threat.part !== ruleThreats[i]?.part),
        result.dropped,
      );
    } catch (error) {
      console.error(`The AI pass for page ${key.pageId} failed`, error);
      await failAiPass(key, failureMessage(error), now());
    }
  });
}

function parseKey(body: unknown): JobKey | null {
  const {
    pageId,
    pageVersion,
    textHash: hash,
    promptVersion,
  } = typeof body === "object" && body !== null
    ? (body as Record<string, unknown>)
    : {};
  if (
    typeof pageId !== "string" ||
    !/^\d+$/.test(pageId) ||
    typeof pageVersion !== "number" ||
    typeof hash !== "string" ||
    !/^[0-9a-f]{64}$/.test(hash) ||
    typeof promptVersion !== "string"
  ) {
    return null;
  }
  return { pageId, pageVersion, textHash: hash, promptVersion };
}
