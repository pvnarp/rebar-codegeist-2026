import { PageReadError, readLocation } from "../page/read-page";
import { saveOpenRequest, takeOpenRequest } from "../store/open-request";
import { findStory } from "../store/story-source";
import { withPage, type ContentContext } from "./macro-context";
import type { IssueContext } from "./story-origin";
import type { OpenRequestResponse, OpenThreatResponse } from "./types";

const NO_STORY = "Rebar has no record of creating this issue.";
const NO_ACCOUNT = "Rebar needs you to be signed in.";

/**
 * Asks the macro on a story's design page to open its threat, the next
 * time this person loads that page. A Confluence macro can't read its
 * page's address, so the Jira panel's link can't carry the threat on its
 * own. The issue comes from the invocation context, the page and threat
 * from Rebar's own story record, and the person must be able to read the
 * page; nothing comes from the caller's payload.
 *
 * @param context The Forge resolver context of the Jira story panel.
 * @param now The time of the click.
 * @returns Whether the request was kept.
 */
export async function openFromStory(
  context: IssueContext & { accountId?: unknown },
  now: Date = new Date(),
): Promise<OpenRequestResponse> {
  const issueId = context.extension?.issue?.id;
  const { accountId } = context;
  if (typeof accountId !== "string" || accountId === "") {
    return { ok: false, message: NO_ACCOUNT };
  }
  if (typeof issueId !== "string" || !/^\d+$/.test(issueId)) {
    return { ok: false, message: NO_STORY };
  }
  const source = await findStory(issueId);
  if (source === null) {
    return { ok: false, message: NO_STORY };
  }
  try {
    await readable(source.pageId);
  } catch (error) {
    if (error instanceof PageReadError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
  await saveOpenRequest(accountId, source.pageId, source.threatId, now);
  return { ok: true };
}

/** Checks the person can read the page or blog post, as Confluence says. */
async function readable(id: string): Promise<void> {
  try {
    await readLocation("page", id);
  } catch (error) {
    if (!(error instanceof PageReadError) || error.status !== 404) {
      throw error;
    }
    await readLocation("blogpost", id);
  }
}

/**
 * The threat this person asked to open on the macro's page from a Jira
 * story, if a fresh request is waiting. Taken once.
 *
 * @param context The Forge resolver context of the macro.
 * @param now The time of the load.
 * @returns The threat id, or null.
 */
export function openedThreat(
  context: ContentContext,
  now: Date = new Date(),
): Promise<OpenThreatResponse> {
  return withPage<OpenThreatResponse>(context, async (call) => ({
    ok: true,
    threatId: await takeOpenRequest(call.accountId, call.id, now),
  }));
}
