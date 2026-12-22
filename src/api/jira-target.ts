import { JiraError, checkProject } from "../jira/issues";
import { saveTarget } from "../store/jira";
import type { JiraTarget, MacroResponse } from "./types";
import {
  EDIT_ONLY,
  stateOf,
  withPage,
  type ContentContext,
} from "./macro-context";

/** A Jira project key, such as `SBX`. */
export const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,31}$/;
/** An issue key, such as `SBX-12`. */
const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,31}-[1-9][0-9]{0,9}$/;

const BAD_PROJECT =
  "Enter a Jira project key, such as SBX. It's the part of an issue key before the dash.";
const BAD_EPIC =
  "Enter the epic's issue key, such as SBX-4, or leave it empty.";
const OTHER_PROJECT =
  "The epic has to be in the same Jira project as the stories.";

/**
 * Sets where the stories of the page the macro sits on go in Jira.
 *
 * @param context The Forge resolver context.
 * @param payload The request from the macro, not yet checked.
 * @param now The time of the change.
 * @returns The macro state, or a message to show.
 */
export function setJiraTarget(
  context: ContentContext,
  payload: unknown,
  now: Date = new Date(),
): Promise<MacroResponse> {
  const parsed = parseJiraTarget(payload);
  if (typeof parsed === "string") {
    return Promise.resolve({ ok: false, message: parsed });
  }
  return withPage(context, async (call) => {
    if (!call.access.canEdit) {
      return { ok: false, message: EDIT_ONLY };
    }
    try {
      await checkProject(parsed.projectKey);
    } catch (error) {
      if (error instanceof JiraError) {
        return { ok: false, message: error.message };
      }
      throw error;
    }
    await saveTarget(call.id, parsed, call.accountId, now);
    return stateOf(call);
  });
}

/**
 * Checks a Jira target from the macro. Keys are trimmed and upper-cased,
 * since that's how people type them.
 *
 * @param payload The request as received.
 * @returns The target, or a message saying what's wrong.
 */
export function parseJiraTarget(payload: unknown): JiraTarget | string {
  const { projectKey, epicKey } =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>)
      : {};
  if (typeof projectKey !== "string" || typeof epicKey !== "string") {
    return BAD_PROJECT;
  }
  const project = projectKey.trim().toUpperCase();
  if (!PROJECT_KEY.test(project)) {
    return BAD_PROJECT;
  }
  const epic = epicKey.trim().toUpperCase();
  if (epic === "") {
    return { projectKey: project, epicKey: null };
  }
  if (!ISSUE_KEY.test(epic)) {
    return BAD_EPIC;
  }
  if (!epic.startsWith(`${project}-`)) {
    return OTHER_PROJECT;
  }
  return { projectKey: project, epicKey: epic };
}
