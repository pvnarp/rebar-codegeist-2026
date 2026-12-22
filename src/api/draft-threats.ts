import type { Draft, DraftRequest, MacroResponse } from "./types";
import type { FirstDraft } from "./welcome";
import { adfToBlocks, countImages } from "../page/adf-text";
import { looksLikeDesign, NOT_A_DESIGN } from "../page/design-check";
import { looksEnglish } from "../page/language";
import { readPage, type PageBody } from "../page/read-page";
import { toSentences, wordCount } from "../page/sentences";
import { queueAiPass } from "../draft/ai-job";
import { applyRules } from "../draft/rule-pack";
import { textHash } from "../draft/text-hash";
import { tieToModel } from "../extract/parts";
import { saveDraft } from "../store/drafts";
import { loadSystemModel } from "../store/system-model";
import {
  EDIT_ONLY,
  stateOf,
  withAiNotice,
  withPage,
  type ContentContext,
} from "./macro-context";

/** Below this many words a draft is allowed but likely thin. */
const SHORT_PAGE_WORDS = 150;

/**
 * AI pass requests that leave the AI pass drafting or done. Any other
 * (a cap, the cooldown, a page too long or empty, a failure to queue)
 * leaves only the rule pack's threats.
 */
const AI_DRAFTING = new Set(["queued", "busy", "cached"]);

/**
 * Drafts threats for the page the macro sits on and saves them, keeping
 * any reviews of threats the new draft finds again.
 *
 * A page that doesn't look like a design isn't drafted, and no AI pass
 * is asked for, unless the request says to draft anyway: the macro then
 * says so and offers both.
 *
 * @param context The Forge resolver context.
 * @param now The time of the draft.
 * @param payload The macro's request; `{ anyway: true }` skips the check.
 * @returns The saved draft, or a message to show.
 */
export function draftThreats(
  context: ContentContext,
  now: Date = new Date(),
  payload?: unknown,
): Promise<MacroResponse> {
  return draftAndQueue(context, now, payload, () => undefined);
}

/**
 * The Draft path, telling `onRequest` what happened to the AI pass
 * request when one was made.
 */
function draftAndQueue(
  context: ContentContext,
  now: Date,
  payload: unknown,
  onRequest: (request: string | undefined) => void,
): Promise<MacroResponse> {
  return withPage(context, async (call) => {
    if (!call.access.canEdit) {
      return { ok: false, message: EDIT_ONLY };
    }
    const page = await readPage(call.type, call.id);
    const fresh = draftFromPage(page);
    const anyway = (payload as DraftRequest | undefined)?.anyway === true;
    if (!anyway && !looksLikeDesign(page.doc, fresh.sentences)) {
      const state = await stateOf(call);
      return state.ok
        ? { ...state, notice: NOT_A_DESIGN, notDesign: true }
        : state;
    }
    const draft = await onSavedParts(call.id, fresh);
    await saveDraft(call.id, draft, call.accountId, now);
    let request: string | undefined;
    try {
      request = await queueAiPass(call.id, draft, call.accountId, now);
    } catch (error) {
      console.error(`Asking for an AI pass on page ${call.id} failed`, error);
    }
    onRequest(request);
    return withAiNotice(await stateOf(call), request);
  });
}

/**
 * Starts a page's first draft through the same path as the macro's
 * Draft button, as the person, so a page made from the welcome opens
 * drafting rather than empty. A page that doesn't read as a design is
 * left undrafted, as Draft leaves it, unless `anyway` says the person
 * gave the text as their design. A failure is logged and never thrown,
 * since the page is already made.
 *
 * @param pageId The new page's content id.
 * @param accountId The person who made it.
 * @param now The time of the draft.
 * @param anyway Draft even when the page doesn't look like a design.
 * @returns Whether the draft started, and whether its AI pass did.
 */
export async function startFirstDraft(
  pageId: string,
  accountId: string,
  now: Date,
  anyway = false,
): Promise<FirstDraft> {
  try {
    let request: string | undefined;
    const response = await draftAndQueue(
      { accountId, extension: { content: { id: pageId, type: "page" } } },
      now,
      anyway ? { anyway: true } : undefined,
      (made) => {
        request = made;
      },
    );
    if (!response.ok || response.notDesign === true) {
      return false;
    }
    return request !== undefined && AI_DRAFTING.has(request) ? true : "rules";
  } catch (error) {
    console.error(`Starting the draft of new page ${pageId} failed`, error);
    return false;
  }
}

/**
 * Starts the first draft of a page made from text the person pasted. It
 * drafts even when the word-list design check would hold the page back,
 * since the person gave the text as their design; the AI caps still
 * apply.
 *
 * @param pageId The new page's content id.
 * @param accountId The person who made it.
 * @param now The time of the draft.
 * @returns Whether the draft started, and whether its AI pass did.
 */
export function startPastedDraft(
  pageId: string,
  accountId: string,
  now: Date,
): Promise<FirstDraft> {
  return startFirstDraft(pageId, accountId, now, true);
}

/**
 * Ties the draft's threats to the parts of the saved system model when
 * the model was drawn from the same text. A redraft of an unchanged page
 * reuses the cached AI pass, so without this its rule-pack threats would
 * lose the parts that pass gave them.
 *
 * @param pageId The Confluence content id.
 * @param draft The new rule-pack draft.
 * @returns The draft, with threats on parts where the model fits.
 */
async function onSavedParts(pageId: string, draft: Draft): Promise<Draft> {
  const saved = await loadSystemModel(pageId);
  if (saved?.status !== "ready" || saved.textHash !== textHash(draft)) {
    return draft;
  }
  return { ...draft, threats: tieToModel(draft.threats, saved.model) };
}

/**
 * Builds a draft from a page body. Pure, so tests can run it on samples.
 *
 * @param page The page title, version and ADF body.
 * @returns Sentences, threats and notes for the reader.
 */
export function draftFromPage(page: PageBody): Draft {
  const sentences = toSentences(adfToBlocks(page.doc));
  const threats = applyRules(sentences);
  const notes: string[] = [];
  const words = wordCount(sentences);
  if (words < SHORT_PAGE_WORDS && countImages(page.doc) > 0) {
    notes.push(
      "This page is mostly a diagram, and Rebar reads text, not images. Describe each part the diagram shows and how data moves between them.",
    );
  } else if (sentences.length === 0) {
    notes.push(
      "Rebar reads the text of a page, and this page has none. Describe the parts of the system and how data moves between them.",
    );
  } else if (words < SHORT_PAGE_WORDS) {
    notes.push(
      "Short pages give thin drafts. Add the system's parts, who calls them and what data they hold.",
    );
  }
  if (!looksEnglish(sentences)) {
    notes.push(
      "This page doesn't look like it's in English. The draft ran, but Rebar's checks read English, so results may be weaker.",
    );
  }
  return {
    pageTitle: page.title,
    pageVersion: page.version,
    sentences,
    threats,
    notes,
  };
}
