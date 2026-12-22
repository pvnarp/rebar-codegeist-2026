import { Queue } from "@forge/events";
import { MAX_COMPARED_PARTS } from "../../prompts/extract-v1";
import { draftFromPage } from "../api/draft-threats";
import { AI_QUEUE } from "../draft/ai-job";
import { passVersion, sectionOf, sentencesFor } from "../draft/pass-version";
import { textHash } from "../draft/text-hash";
import { alignModel } from "../drift/align";
import { diffModels, removedQuotes } from "../drift/diff";
import { sectionOnPage } from "../drift/section";
import { extractWithAi } from "../extract/ai-pass";
import { announce } from "../live/page-channel";
import { readPageAsApp } from "../page/read-page";
import { loadDraft, loadSentences } from "../store/drafts";
import {
  claimDrift,
  clearDrift,
  deletePageData,
  finishDrift,
  startDrift,
  type DriftKey,
} from "../store/drift";
import { loadSystemModel } from "../store/system-model";

const TOO_MANY =
  "The edited page describes too many parts to compare. Redraft open threats to see the new threat model.";
const FAILED =
  "Rebar couldn't compare the edited page with its threat model. Redraft open threats to see the new one.";

/** The page an event is about. */
interface PageEvent {
  pageId: string;
  version: number | null;
}

/** The `kind` that marks a second look on the shared AI queue. */
export const SECOND_LOOK = "second-look";

/**
 * How long to wait before each new read when the app reads an older page
 * version than the event names: Confluence can answer with the version
 * before the edit for a moment after it. 1 s, 2 s and 4 s add up to 7 s
 * of waiting over 4 reads. Forge's invocation limits name 25 s for user,
 * web trigger and scheduled calls and no separate limit for product
 * event triggers (limits-invocation/, checked 2026-12-14), so this stays
 * well inside the strictest one named.
 */
export const READ_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000];

/** How the trigger waits between reads; tests pass delays that don't sleep. */
export interface ReadRetry {
  delays: readonly number[];
  sleep: (ms: number) => Promise<void>;
}

const DEFAULT_RETRY: ReadRetry = {
  delays: READ_RETRY_DELAYS_MS,
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

/**
 * Logs why the second look for a page stopped or went on: one info line
 * per return, with ids and reasons only, never page text.
 */
function logLook(pageId: string, reason: string): void {
  console.info(`Second look for page ${pageId}: ${reason}`);
}

/**
 * The second look after a page edit. It runs as the app, since an edit
 * has no macro open. It reads only the page in the event, only when that
 * page has a reviewed system model, and only the version the event names:
 * a newer edit has its own event, and an older read is retried a few
 * times (READ_RETRY_DELAYS_MS). When the text changed, it takes a run
 * from the daily AI cap and queues the model call on the AI queue, whose
 * consumer may run for minutes; no model call runs in the trigger. It
 * never changes a threat; people check the changed parts from the macro,
 * and what that drafts stays a draft until reviewed. Failures are saved
 * for the macro and never rethrown, so Forge doesn't pay for a retry.
 * Every return logs one line saying why (logLook).
 *
 * @param event The `avi:confluence:updated:page` event, not yet checked.
 * @param now The clock.
 * @param queue The queue the model call runs from.
 * @param retry How long to wait between reads of an older version.
 */
export async function onPageUpdated(
  event: unknown,
  now: () => Date = () => new Date(),
  queue: Pick<Queue, "push"> = new Queue({ key: AI_QUEUE }),
  retry: ReadRetry = DEFAULT_RETRY,
): Promise<void> {
  const page = parseEvent(event);
  if (page === null) {
    console.info("Second look skipped: the event names no page");
    return;
  }
  if (selfGenerated(event)) {
    logLook(page.pageId, "skipped, the app's own edit");
    return;
  }
  const [reviewed, saved, before] = await Promise.all([
    loadSystemModel(page.pageId),
    loadDraft(page.pageId),
    loadSentences(page.pageId),
  ]);
  const missing =
    reviewed === null
      ? "no threat model"
      : reviewed.status !== "ready"
        ? `threat model status is ${reviewed.status}`
        : saved === null
          ? "no saved draft"
          : reviewed.textHash !==
              textHash({ pageTitle: saved.pageTitle, sentences: before })
            ? "threat model is for older text than the draft"
            : null;
  if (missing !== null || reviewed === null) {
    logLook(page.pageId, `skipped, ${missing ?? "no threat model"}`);
    return;
  }
  let key: DriftKey | null = null;
  try {
    const edited = await readVersion(page, retry);
    if (page.version !== null && edited.pageVersion !== page.version) {
      logLook(
        page.pageId,
        edited.pageVersion > page.version
          ? `skipped, read version ${String(edited.pageVersion)}, newer than event version ${String(page.version)}, which has its own event`
          : `gave up, read version ${String(edited.pageVersion)} after ${String(retry.delays.length + 1)} reads, older than event version ${String(page.version)}`,
      );
      return;
    }
    const hash = textHash(edited);
    if (hash === reviewed.textHash) {
      await clearDrift(page.pageId);
      logLook(page.pageId, "skipped, text unchanged since review");
      return;
    }
    key = {
      pageId: page.pageId,
      pageVersion: edited.pageVersion,
      textHash: hash,
      baseHash: reviewed.textHash,
    };
    const start = await startDrift(key, now());
    if (start !== "started") {
      logLook(page.pageId, `not queued, ${start}`);
      return;
    }
    await queue.push({ body: { kind: SECOND_LOOK, ...key } });
    logLook(page.pageId, `queued for version ${String(edited.pageVersion)}`);
    await announce(page.pageId, {
      kind: "drift",
      pageVersion: edited.pageVersion,
    });
  } catch (error) {
    console.error(`The second look for page ${page.pageId} failed`, error);
    await saveFailure(key, now);
  }
}

/**
 * Reads the page as the app, and reads again after each delay while the
 * read is older than the version the event names.
 */
async function readVersion(
  page: PageEvent,
  retry: ReadRetry,
): Promise<ReturnType<typeof draftFromPage>> {
  let edited = draftFromPage(await readPageAsApp(page.pageId));
  for (const delay of retry.delays) {
    if (page.version === null || edited.pageVersion >= page.version) {
      break;
    }
    logLook(
      page.pageId,
      `read version ${String(edited.pageVersion)}, older than event version ${String(page.version)}, reading again in ${String(delay)} ms`,
    );
    await retry.sleep(delay);
    edited = draftFromPage(await readPageAsApp(page.pageId));
  }
  return edited;
}

/**
 * Whether a queue event is a second look rather than an AI pass.
 *
 * @param body The queue event body, not yet checked.
 */
export function isSecondLook(body: unknown): boolean {
  return (body as { kind?: unknown } | null)?.kind === SECOND_LOOK;
}

/**
 * Runs one queued second look: reads the edited page as the app again,
 * draws its model, or only the reviewed section's when the reviewed model
 * was drawn for one, and saves what changed since the reviewed model. Its
 * daily-cap run was taken when it was queued. It first claims the
 * queued look, and stops when that claim fails, so a repeated queue
 * delivery pays for no second model call. It also stops when the page
 * text or the reviewed model moved on: the newer edit has its own event,
 * and a new review replaces the comparison.
 *
 * @param event The queue event, not yet checked.
 * @param now The clock.
 */
export async function runSecondLook(
  event: { body?: unknown },
  now: () => Date = () => new Date(),
): Promise<void> {
  const key = parseDriftKey(event.body);
  if (key === null) {
    console.error("Second look skipped: the queue event had no usable body");
    return;
  }
  if (!(await claimDrift(key, now()))) {
    logLook(key.pageId, "skipped, already taken or replaced by a newer edit");
    return;
  }
  try {
    const [reviewed, saved, before, page] = await Promise.all([
      loadSystemModel(key.pageId, true),
      loadDraft(key.pageId),
      loadSentences(key.pageId),
      readPageAsApp(key.pageId),
    ]);
    const edited = draftFromPage(page);
    const old =
      reviewed?.status !== "ready"
        ? "no reviewed threat model"
        : reviewed.textHash !== key.baseHash
          ? "threat model was reviewed again"
          : saved === null
            ? "no saved draft"
            : textHash(edited) !== key.textHash
              ? "page was edited again"
              : null;
    if (old !== null || reviewed?.status !== "ready" || saved === null) {
      logLook(key.pageId, `skipped, ${old ?? "no reviewed threat model"}`);
      // The stored look stays running until a newer edit replaces it, so
      // the card reads it as failed once it is stale (STALE_AFTER_MS).
      return;
    }
    const drawnFor = sectionOf(reviewed.jobVersion ?? "");
    const section =
      drawnFor === null
        ? null
        : sectionOnPage(drawnFor, before, page.doc, edited.sentences);
    const read =
      drawnFor === null
        ? edited.sentences
        : section === null
          ? null
          : sentencesFor(passVersion(section), edited.sentences);
    const result =
      read === null
        ? null
        : await extractWithAi(edited.pageTitle, read, {
            partNames: reviewed.model.components.map(({ name }) => name),
            maxParts: MAX_COMPARED_PARTS,
          });
    const aligned =
      result === null || result.tooMany
        ? null
        : alignModel(reviewed.model, before, result.model, edited.sentences);
    const outcome =
      result === null
        ? { message: FAILED }
        : aligned === null
          ? { message: TOO_MANY }
          : {
              changes: diffModels(
                reviewed.model,
                before,
                aligned.model,
                edited.sentences,
              ),
              removedQuotes: removedQuotes(
                saved.threats.filter(({ current }) => current),
                edited.sentences,
              ),
              model: aligned.model,
            };
    const ignored = aligned?.ignored ?? 0;
    if (await finishDrift(key, outcome, now())) {
      logLook(
        key.pageId,
        result === null
          ? "finished, the reviewed section is gone"
          : "message" in outcome
            ? "finished, too many parts to compare"
            : `finished, parts changed: ${String(outcome.changes.length)}${ignored === 0 ? "" : `, redraw additions from unchanged text left out: ${String(ignored)}`}`,
      );
      await announce(key.pageId, {
        kind: "drift",
        pageVersion: edited.pageVersion,
      });
    } else {
      logLook(key.pageId, "finished, but a newer edit replaced it");
    }
  } catch (error) {
    console.error(`The second look for page ${key.pageId} failed`, error);
    await saveFailure(key, now);
  }
}

async function saveFailure(
  key: DriftKey | null,
  now: () => Date,
): Promise<void> {
  if (key === null) {
    return;
  }
  try {
    if (await finishDrift(key, { message: FAILED }, now())) {
      logLook(key.pageId, "failed, saved the message for the card");
      await announce(key.pageId, {
        kind: "drift",
        pageVersion: key.pageVersion,
      });
    }
  } catch (saveError) {
    console.error(
      `Saving the failed second look for page ${key.pageId} failed`,
      saveError,
    );
  }
}

function parseDriftKey(body: unknown): DriftKey | null {
  const {
    pageId,
    pageVersion,
    textHash: hash,
    baseHash,
  } = typeof body === "object" && body !== null
    ? (body as Record<string, unknown>)
    : {};
  const sha = /^[0-9a-f]{64}$/;
  if (
    typeof pageId !== "string" ||
    !/^\d+$/.test(pageId) ||
    typeof pageVersion !== "number" ||
    typeof hash !== "string" ||
    !sha.test(hash) ||
    typeof baseHash !== "string" ||
    !sha.test(baseHash)
  ) {
    return null;
  }
  return { pageId, pageVersion, textHash: hash, baseHash };
}

/**
 * Deletes what Rebar stored for a page once the page is deleted. Runs as
 * the app and reads nothing from Confluence.
 *
 * Not wired to a trigger: receiving `avi:confluence:deleted:page` needs
 * the broad `write:confluence-content` scope, and Pavan decides whether
 * to add it (docs/decisions.md). To wire it back, add a `page-cleanup`
 * trigger and a function whose handler calls this, plus the scope.
 *
 * @param event The `avi:confluence:deleted:page` event, not yet checked.
 */
export async function onPageDeleted(event: unknown): Promise<void> {
  const page = parseEvent(event);
  if (page === null) {
    return;
  }
  await deletePageData(page.pageId);
  console.info(`Deleted the stored threat model of page ${page.pageId}`);
}

/**
 * Reads the page id and version from a Confluence page event: the page
 * is `content.id` and its version `content.version.number`.
 *
 * @param event The event, not yet checked.
 * @returns The page, or null when the event isn't about a page.
 */
function parseEvent(event: unknown): PageEvent | null {
  const content = (
    event as {
      content?: {
        id?: unknown;
        type?: unknown;
        version?: { number?: unknown };
      };
    } | null
  )?.content;
  const id = content?.id;
  if (content?.type !== "page" || typeof id !== "string" || !/^\d+$/.test(id)) {
    return null;
  }
  const version = content.version?.number;
  return { pageId: id, version: typeof version === "number" ? version : null };
}

/**
 * Whether the app's own write caused the event. Forge's cost guide says
 * the manifest's `ignoreSelf` filter works only for Jira events, so the
 * handler drops these itself.
 */
function selfGenerated(event: unknown): boolean {
  return (event as { selfGenerated?: unknown } | null)?.selfGenerated === true;
}
