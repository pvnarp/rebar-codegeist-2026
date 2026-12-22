import { queueAiPass } from "../draft/ai-job";
import { textHash } from "../draft/text-hash";
import { adfToBlocks } from "../page/adf-text";
import { readPage } from "../page/read-page";
import { pageBlocks as blocksOf } from "../page/page-blocks";
import { pageSections } from "../page/sections";
import { toSentences } from "../page/sentences";
import { loadDraft, loadSentences } from "../store/drafts";
import {
  AI_NOT_QUEUED,
  EDIT_ONLY,
  stateOf,
  withPage,
  type ContentContext,
} from "./macro-context";
import type {
  MacroResponse,
  PageBlocksResponse,
  SectionsResponse,
  SentenceSectionsResponse,
} from "./types";

const CHANGED =
  "The page changed since its last draft. Redraft open threats, then pick a section.";
const NO_SECTION = "That section isn't on the page any more. Pick another.";
const NOT_QUEUED: Record<string, string> = {
  ...AI_NOT_QUEUED,
  busy: "Rebar is already drawing a map for this page. It shows here when it's done.",
  capped:
    "Rebar has used today's AI drafts for this site. Try the section again tomorrow.",
};

/**
 * Lists the sections of the page the macro sits on, by heading, for a
 * page whose system has too many parts to draw at once.
 *
 * @param context The Forge resolver context.
 * @returns The sections, or a message to show.
 */
export function listSections(
  context: ContentContext,
): Promise<SectionsResponse> {
  return withPage<SectionsResponse>(context, async (call) => {
    if (!call.access.canEdit) {
      return { ok: false, message: EDIT_ONLY };
    }
    const page = await readPage(call.type, call.id);
    const sections = pageSections(page.doc);
    return {
      ok: true,
      sections: sections.map(({ heading, sentences }, index) => ({
        index,
        heading,
        sentences,
      })),
    };
  });
}

/**
 * The headings of the page the macro sits on, each with the sentence ids
 * under it, so the card can say which section a quoted sentence is in.
 * Read-only, for anyone who can read the page. The page is read as the
 * user, and the sections are returned only when its text still matches
 * the saved draft, so the ids point at the same sentences; otherwise the
 * list is empty.
 *
 * @param context The Forge resolver context.
 * @returns The sections, empty when the page changed, or a message.
 */
export function sentenceSections(
  context: ContentContext,
): Promise<SentenceSectionsResponse> {
  return withPage<SentenceSectionsResponse>(context, async (call) => {
    const [page, saved, sentences] = await Promise.all([
      readPage(call.type, call.id),
      loadDraft(call.id),
      loadSentences(call.id),
    ]);
    const current = toSentences(adfToBlocks(page.doc));
    if (
      saved === null ||
      textHash({ pageTitle: page.title, sentences: current }) !==
        textHash({ pageTitle: saved.pageTitle, sentences })
    ) {
      return { ok: true, sections: [] };
    }
    return {
      ok: true,
      sections: pageSections(page.doc).map(({ heading, from, to }) => ({
        heading,
        from,
        to,
      })),
    };
  });
}

/**
 * The page the macro sits on, as blocks for the full-screen review:
 * headings, paragraphs, list items and table rows, each with its sentence
 * ids, plus the sections. Read-only, for anyone who can read the page.
 * The page is read as the user, and nothing is returned when its text no
 * longer matches the saved draft, so the ids point at the same sentences.
 *
 * @param context The Forge resolver context.
 * @returns The sections and blocks, empty when the page changed.
 */
export function pageBlocks(
  context: ContentContext,
): Promise<PageBlocksResponse> {
  return withPage<PageBlocksResponse>(context, async (call) => {
    const [page, saved, sentences] = await Promise.all([
      readPage(call.type, call.id),
      loadDraft(call.id),
      loadSentences(call.id),
    ]);
    const current = toSentences(adfToBlocks(page.doc));
    if (
      saved === null ||
      textHash({ pageTitle: page.title, sentences: current }) !==
        textHash({ pageTitle: saved.pageTitle, sentences })
    ) {
      return { ok: true, sections: [], blocks: null };
    }
    return {
      ok: true,
      sections: pageSections(page.doc).map(({ heading, from, to }) => ({
        heading,
        from,
        to,
      })),
      blocks: blocksOf(page.doc),
    };
  });
}

/**
 * Asks for an AI pass over one section of the page: the system model is
 * drawn from that section's sentences only, and its threats drafted per
 * part. The page is read again as the user, and the section's sentence
 * ids are used only when the page text still matches the saved draft,
 * so they point at the same sentences.
 *
 * @param context The Forge resolver context.
 * @param request The section's place in the list, not yet checked.
 * @param now The time of the request.
 * @returns The macro state, or a message to show.
 */
export function modelSection(
  context: ContentContext,
  request: unknown,
  now: Date = new Date(),
): Promise<MacroResponse> {
  return withPage(context, async (call) => {
    if (!call.access.canEdit) {
      return { ok: false, message: EDIT_ONLY };
    }
    const index = (request as { index?: unknown } | null)?.index;
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0) {
      return { ok: false, message: NO_SECTION };
    }
    const page = await readPage(call.type, call.id);
    const [saved, sentences] = await Promise.all([
      loadDraft(call.id),
      loadSentences(call.id),
    ]);
    const current = toSentences(adfToBlocks(page.doc));
    if (
      saved === null ||
      textHash({ pageTitle: page.title, sentences: current }) !==
        textHash({ pageTitle: saved.pageTitle, sentences })
    ) {
      return { ok: false, message: CHANGED };
    }
    const section = pageSections(page.doc)[index];
    if (section === undefined) {
      return { ok: false, message: NO_SECTION };
    }
    const queued = await queueAiPass(
      call.id,
      {
        pageTitle: saved.pageTitle,
        pageVersion: saved.pageVersion,
        sentences,
        threats: [],
        notes: [],
      },
      call.accountId,
      now,
      undefined,
      { from: section.from, to: section.to },
    );
    const response = await stateOf(call);
    const notice = NOT_QUEUED[queued];
    return response.ok && notice !== undefined
      ? { ...response, notice }
      : response;
  });
}
