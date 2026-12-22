import { readLocation, readPage } from "../page/read-page";
import { reviewSection, withReviewSection } from "../page/review-section";
import { ConfluenceError } from "../page/sample-page";
import { updatePage } from "../page/write-page";
import type { MacroResponse } from "./types";
import {
  EDIT_ONLY,
  stateOf,
  withPage,
  type ContentContext,
  type MacroCall,
} from "./macro-context";
import type { AdfNode } from "../page/adf-text";

const NO_DRAFT = "Draft the threat model before recording the review.";
const NOTHING_DECIDED =
  "Accept or dismiss at least one risk before recording the review.";
const NOT_SAVED =
  "Confluence wouldn't publish the change. The page may have changed at the same moment, or this space needs approval before changes publish. Try again, or ask a space admin.";
const RECORDED =
  "Recorded the Security review section on this page. Recording again replaces it.";
const VERSION_MESSAGE = "Rebar: recorded the security review";

/**
 * Writes the Security review section onto the page the macro sits on, as
 * the person who pressed Record review: the date, the reviewer, each
 * accepted risk with its story link, and each dismissed risk with its
 * reason. Recording again replaces the section. Every page reader sees
 * the section, so it names each story "Story in Jira" and never by key,
 * whatever the recorder can browse.
 *
 * @param context The Forge resolver context.
 * @param now The time of the record.
 * @param timeZone The recorder's zone from their browser, for the date
 *   in the section; null shows it in UTC.
 * @returns The macro state with a notice, or a message.
 */
export function recordReview(
  context: ContentContext,
  now: Date = new Date(),
  timeZone: string | null = null,
): Promise<MacroResponse> {
  return withPage(context, async (call) => {
    if (!call.access.canEdit) {
      return { ok: false, message: EDIT_ONLY };
    }
    const state = await stateOf(call);
    if (!state.ok) {
      return state;
    }
    const { draft } = state.state;
    if (draft === null) {
      return { ok: false, message: NO_DRAFT };
    }
    // Risks the latest draft no longer finds aren't written, so they
    // don't count as decided either.
    if (
      draft.threats.every(
        ({ review, current }) => !current || review.status === "draft",
      )
    ) {
      return { ok: false, message: NOTHING_DECIDED };
    }
    const location = await readLocation(call.type, call.id);
    const section = reviewSection({
      at: now,
      timeZone,
      reviewer: call.accountId,
      threats: draft.threats,
      siteUrl: location === null ? null : new URL(location.url).origin,
    });
    try {
      await writeSection(call, section);
    } catch (error) {
      if (error instanceof ConfluenceError) {
        return { ok: false, message: error.message };
      }
      throw error;
    }
    return { ...state, notice: RECORDED };
  });
}

/**
 * Reads the latest version and writes the section into it, once more on
 * a conflict, so an edit made at the same moment isn't lost.
 */
async function writeSection(call: MacroCall, section: AdfNode): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const page = await readPage(call.type, call.id);
    const saved = await updatePage(
      call.type,
      call.id,
      page,
      withReviewSection(page.doc, section),
      VERSION_MESSAGE,
    );
    if (saved === "saved") {
      return;
    }
  }
  throw new ConfluenceError(NOT_SAVED);
}
