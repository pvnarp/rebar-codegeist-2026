import {
  PageReadError,
  readLocation,
  type PageLocation,
} from "../page/read-page";
import { loadDraft, loadSentences } from "../store/drafts";
import { findStory } from "../store/story-source";
import { loadSystemModel } from "../store/system-model";
import { currentModel } from "./macro-context";
import type { StoryResponse } from "./types";

/** The part of the Forge resolver context the story panel reads. */
export interface IssueContext {
  extension?: { issue?: { id?: unknown } };
}

const NO_ISSUE = "Rebar couldn't tell which issue this is. Reload the page.";
const NOT_A_STORY =
  "Rebar has no record of creating this issue, so it has no threat to show.";
const NO_PAGE =
  "You can't read the Confluence page this story came from, so Rebar can't show its threat.";
const GONE =
  "The threat behind this story is no longer in the page's threat model.";

/** Statuses that mean the user can't read the content, or it isn't there. */
const NO_ACCESS = new Set([403, 404]);

/**
 * Loads the threat a Jira story was created for, so the story's assignee
 * can see why it exists. The issue comes from the invocation context and
 * the page from Rebar's own record of the stories it created, never from
 * the issue's properties, which anyone who can edit the issue can change.
 * The threat, and the map of its page's parts, are shown only to people
 * who can read its page.
 *
 * @param context The Forge resolver context.
 * @returns The threat and its page, or a message to show.
 */
export async function loadStoryOrigin(
  context: IssueContext,
): Promise<StoryResponse> {
  const issueId = context.extension?.issue?.id;
  if (typeof issueId !== "string" || !/^\d+$/.test(issueId)) {
    return { ok: false, message: NO_ISSUE };
  }
  try {
    return await originOf(issueId);
  } catch (error) {
    if (error instanceof PageReadError) {
      return {
        ok: false,
        message:
          error.status !== null && NO_ACCESS.has(error.status)
            ? NO_PAGE
            : error.message,
      };
    }
    console.error(`Loading the threat for issue ${issueId} failed`, error);
    throw error;
  }
}

async function originOf(issueId: string): Promise<StoryResponse> {
  const source = await findStory(issueId);
  if (source === null) {
    return { ok: false, message: NOT_A_STORY };
  }
  const location = await locate(source.pageId);
  const draft = await loadDraft(source.pageId);
  const threat = draft?.threats.find(({ id }) => id === source.threatId);
  if (draft === null || threat === undefined) {
    return { ok: false, message: GONE };
  }
  const sentences = await loadSentences(source.pageId);
  const model = await loadSystemModel(source.pageId);
  return {
    ok: true,
    origin: {
      threat: { ...threat, story: null },
      pageTitle: location?.title ?? draft.pageTitle,
      pageUrl: location?.url ?? null,
      model: currentModel(draft, sentences, model),
    },
  };
}

/**
 * Reads where a page or blog post lives, as the current user. Rebar
 * doesn't record which of the two a story's page is, so it tries a page
 * first, and a blog post only when Confluence finds no page.
 *
 * @param id The content id.
 * @returns The title and address, or null when Confluence gives none.
 * @throws PageReadError when the user can read neither.
 */
async function locate(id: string): Promise<PageLocation | null> {
  try {
    return await readLocation("page", id);
  } catch (error) {
    if (!(error instanceof PageReadError) || error.status !== 404) {
      throw error;
    }
    return readLocation("blogpost", id);
  }
}
