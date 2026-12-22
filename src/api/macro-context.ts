import { ForgeSQLAPIError } from "@forge/sql";
import { textHash } from "../draft/text-hash";
import { canBrowseProject } from "../jira/issues";
import { loadAiPass, STALE_AFTER_MS } from "../store/ai-jobs";
import { loadDrift, type Drift } from "../store/drift";
import { loadDraft as loadSaved, loadSentences } from "../store/drafts";
import { loadTarget } from "../store/jira";
import { loadSystemModel } from "../store/system-model";
import {
  PageReadError,
  readAccess,
  type ContentType,
  type PageAccess,
} from "../page/read-page";
import type { SavedSystemModel } from "../extract/model";
import type {
  MacroResponse,
  MacroState,
  SavedDraft,
  SecondLookStatus,
  Sentence,
  Story,
} from "./types";

/** The part of the Forge resolver context the macro operations read. */
export interface ContentContext {
  accountId?: unknown;
  extension?: { content?: { id?: unknown; type?: unknown } };
}

/** The page the macro sits on and the person using it. */
export interface MacroCall {
  type: ContentType;
  id: string;
  accountId: string;
  access: PageAccess;
}

const NOT_SAVED =
  "Rebar works on a saved Confluence page. Publish the page first.";
const NO_ACCOUNT = "Rebar needs you to be signed in to Confluence.";
const STORE_FAILED =
  "Rebar couldn't read its saved threats for this page. Reload in a minute. If it keeps happening, ask your Confluence admin to check Rebar.";

/**
 * What the macro says when a page limit kept an AI pass from being
 * queued (see takeRun). The site cap is saved on the pass itself, so the
 * AI line shows it instead.
 */
export const AI_NOT_QUEUED: Record<string, string> = {
  cooldown:
    "Rebar ran AI on this page less than 2 minutes ago, so no new AI pass started. The rule pack's threats are below; try again in a couple of minutes.",
  "page-capped":
    "This page has used its 5 AI drafts for today, so other pages keep theirs. The rule pack's threats are below, and AI drafting starts again tomorrow.",
};

/**
 * Adds the note for an AI pass a page limit kept from queuing.
 *
 * @param response The macro response.
 * @param request What happened to the AI pass request, if it was made.
 * @returns The response, with a notice when one applies.
 */
export function withAiNotice(
  response: MacroResponse,
  request: string | undefined,
): MacroResponse {
  const notice = request === undefined ? undefined : AI_NOT_QUEUED[request];
  return response.ok && notice !== undefined
    ? { ...response, notice }
    : response;
}

/** A message to show instead of a result. */
export interface Refusal {
  ok: false;
  message: string;
}

/** Only people who can edit the page may draft, review or create stories. */
export const EDIT_ONLY =
  "Only people who can edit this page can draft or review its threats.";

/**
 * Runs a macro operation for the page in the invocation context. The page
 * comes from the context, never from the caller's payload, so a caller
 * can't point Rebar at another page. The caller must be able to read the
 * page. Confluence's refusals become messages for the macro to show; other
 * errors are rethrown, so Forge can ask the user for consent when it
 * needs to.
 *
 * @param context The Forge resolver context.
 * @param operation The work to do once the page and access are known.
 * @returns The macro state, or a message to show.
 */
export async function withPage<T extends { ok: boolean } = MacroResponse>(
  context: ContentContext,
  operation: (call: MacroCall) => Promise<T | Refusal>,
): Promise<T | Refusal> {
  const content = context.extension?.content;
  const id = content?.id;
  const type: ContentType = content?.type === "blogpost" ? "blogpost" : "page";
  if (typeof id !== "string" || !/^\d+$/.test(id)) {
    return { ok: false, message: NOT_SAVED };
  }
  const { accountId } = context;
  if (typeof accountId !== "string" || accountId === "") {
    return { ok: false, message: NO_ACCOUNT };
  }
  try {
    const access = await readAccess(type, id);
    return await operation({ type, id, accountId, access });
  } catch (error) {
    if (error instanceof PageReadError) {
      return { ok: false, message: error.message };
    }
    console.error(`A macro operation on ${type} ${id} failed`, error);
    // Rebar's own database: say so. Other platform errors go through, so
    // Forge can ask for consent.
    if (error instanceof ForgeSQLAPIError) {
      return { ok: false, message: STORE_FAILED };
    }
    throw error;
  }
}

/**
 * Builds the response the macro shows: the saved draft, the page
 * sentences it read, the system model of that text (see currentModel),
 * what changed on the page since, and what the person may do.
 *
 * @param call The page and access.
 * @returns The macro state.
 */
export async function stateOf(
  call: MacroCall,
  now: Date = new Date(),
): Promise<MacroResponse> {
  const draft = await loadSaved(call.id);
  const sentences = draft === null ? [] : await loadSentences(call.id);
  const model = currentModel(
    draft,
    sentences,
    draft === null ? null : await loadSystemModel(call.id),
  );
  const drift = model === null ? null : await loadDrift(call.id);
  const lookStatus = secondLookStatusOf(drift, model?.textHash ?? null, now);
  const state: MacroState = {
    draft: draft === null ? null : await hideStoryKeys(draft),
    sentences,
    ai: await loadAiPass(call.id),
    model,
    secondLook:
      drift?.status === "ready" && drift.baseHash === model?.textHash
        ? {
            pageVersion: drift.pageVersion,
            changes: drift.changes,
            removedQuotes: drift.removedQuotes,
          }
        : null,
    ...(lookStatus === null ? {} : { secondLookStatus: lookStatus }),
    jira: await loadTarget(call.id),
    canEdit: call.access.canEdit,
  };
  return { ok: true, state };
}

/** What the card says when a look ran past the stale limit. */
export const STALE_LOOK =
  "Rebar's comparison of the edited page stopped. Redraft open threats to see the new threat model.";

/** What the card says for a failed look saved without a message. */
const FAILED_LOOK =
  "Rebar couldn't compare the edited page with its threat model. Redraft open threats to see the new one.";

/**
 * Where a second look that isn't ready stands, for the card: comparing
 * while queued or running, or failed with its saved message. A look
 * queued or running for STALE_AFTER_MS or longer reads as failed. Its
 * stored row is left as it is: the next page edit replaces it (startDrift
 * treats a stale look as free), and a late queue delivery may still
 * finish it, which publishes to the card. Only a look for the shown model
 * counts; a ready look is secondLook's.
 *
 * @param drift The saved second look, if any.
 * @param modelHash The text hash of the shown model, if any.
 * @param now The clock.
 * @returns The status, or null when the card shows none.
 */
export function secondLookStatusOf(
  drift: Drift | null | undefined,
  modelHash: string | null,
  now: Date,
): SecondLookStatus | null {
  // Undefined too: stateOf has always let loadDrift give it.
  if (modelHash === null || drift?.baseHash !== modelHash) {
    return null;
  }
  if (drift.status === "failed") {
    return { status: "failed", message: drift.message ?? FAILED_LOOK };
  }
  if (drift.status === "queued" || drift.status === "running") {
    const updated = Date.parse(drift.updatedAt ?? "");
    return Number.isNaN(updated) || now.getTime() - updated < STALE_AFTER_MS
      ? { status: "comparing" }
      : { status: "failed", message: STALE_LOOK };
  }
  return null;
}

/** What a reader who can't browse a story's Jira project sees for it. */
export const HIDDEN_STORY = "in Jira";

/**
 * Leaves out the key and status name of each story in a Jira project the
 * current user can't browse. Stories are read as the app, so without
 * this any page reader would see them. Each project is asked about once.
 *
 * shortcut: the project comes from the key as Rebar created it, so a
 * story moved to another project is checked against the first one; read
 * the issue as the user if stories start moving between projects.
 *
 * @param draft The saved draft.
 * @param canBrowse Whether the user may browse a project, by its key.
 * @returns The draft, with hidden stories named "in Jira".
 */
export async function hideStoryKeys(
  draft: SavedDraft,
  canBrowse: (projectKey: string) => Promise<boolean> = canBrowseProject,
): Promise<SavedDraft> {
  const checks = new Map<string, Promise<boolean>>();
  const threats = await Promise.all(
    draft.threats.map(async (threat) => {
      // A threat built in memory may come without the field at all.
      const story = threat.story as Story | null | undefined;
      if (story === null || story === undefined) {
        return threat;
      }
      const project = story.key.split("-")[0] ?? "";
      let check = checks.get(project);
      if (check === undefined) {
        check = canBrowse(project);
        checks.set(project, check);
      }
      return (await check)
        ? threat
        : {
            ...threat,
            story: { ...story, key: HIDDEN_STORY, statusName: null },
          };
    }),
  );
  return { ...draft, threats };
}

/**
 * The system model, if it was made from the text the latest draft read.
 * A model of older text is dropped, so a redraft of an edited page never
 * draws parts the new sentences don't have.
 *
 * @param draft The saved draft, if any.
 * @param sentences The sentences that draft read.
 * @param model The saved system model, if any.
 * @returns The model, or null.
 */
export function currentModel(
  draft: SavedDraft | null,
  sentences: readonly Sentence[],
  model: SavedSystemModel | null,
): SavedSystemModel | null {
  return draft !== null &&
    model !== null &&
    model.textHash ===
      textHash({ pageTitle: draft.pageTitle, sentences: [...sentences] })
    ? model
    : null;
}
