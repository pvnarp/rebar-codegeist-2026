import { JiraError, checkProject, isJiraAdmin } from "../jira/issues";
import { loadSettings, saveSettings } from "../store/settings";
import { PROJECT_KEY } from "./jira-target";
import { SEVERITIES, type Settings, type SettingsResponse } from "./types";

/** The part of the Forge resolver context the settings read. */
export interface SettingsContext {
  accountId?: unknown;
}

export const ADMIN_ONLY = "Only Jira admins can change Rebar settings.";
const BAD_PROJECT =
  "Enter a Jira project key, such as SBX, or leave it empty so each page picks its own.";
const BAD_TYPE =
  "Enter a story type name, such as Story, or leave it empty to let Rebar choose.";
const BAD_SEVERITY = "Pick the lowest severity that becomes a story.";

/**
 * Loads the site settings. When asked (the settings page asks), it also
 * says whether the user is a Jira admin and so may change them; the macro
 * doesn't ask, so it never has to reach Jira.
 *
 * @param payload `{ askAdmin: true }` from the settings page.
 * @returns The settings, or a message.
 */
export async function loadSettingsFor(
  payload: unknown,
): Promise<SettingsResponse> {
  const settings = await loadSettings();
  const askAdmin =
    typeof payload === "object" &&
    payload !== null &&
    (payload as { askAdmin?: unknown }).askAdmin === true;
  if (!askAdmin) {
    return { ok: true, settings, canChange: false };
  }
  try {
    return { ok: true, settings, canChange: await isJiraAdmin() };
  } catch (error) {
    if (error instanceof JiraError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
}

/**
 * Saves the site settings, only for a Jira admin. The resolver is shared
 * by every module and Forge's module context isn't safe for
 * authorization, so the check asks Jira as the user, here.
 *
 * @param context The Forge resolver context.
 * @param payload The request from the settings page, not yet checked.
 * @param now The time of the change.
 * @returns The saved settings, or a message.
 */
export async function saveSettingsFor(
  context: SettingsContext,
  payload: unknown,
  now: Date = new Date(),
): Promise<SettingsResponse> {
  const { accountId } = context;
  if (typeof accountId !== "string" || accountId === "") {
    return { ok: false, message: ADMIN_ONLY };
  }
  const parsed = parseSettings(payload);
  if (typeof parsed === "string") {
    return { ok: false, message: parsed };
  }
  try {
    if (!(await isJiraAdmin())) {
      return { ok: false, message: ADMIN_ONLY };
    }
    if (parsed.projectKey !== null) {
      await checkProject(parsed.projectKey);
    }
  } catch (error) {
    if (error instanceof JiraError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
  await saveSettings(parsed, accountId, now);
  return { ok: true, settings: parsed, canChange: true };
}

/**
 * Checks settings from the settings page. Keys are trimmed and
 * upper-cased, since that's how people type them.
 *
 * @param payload The request as received.
 * @returns The settings, or a message saying what's wrong.
 */
export function parseSettings(payload: unknown): Settings | string {
  const { projectKey, issueType, minSeverity, showDismissed } =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>)
      : {};
  if (typeof projectKey !== "string") {
    return BAD_PROJECT;
  }
  const project = projectKey.trim().toUpperCase();
  if (project !== "" && !PROJECT_KEY.test(project)) {
    return BAD_PROJECT;
  }
  const type = parseIssueType(issueType);
  if (type === undefined) {
    return BAD_TYPE;
  }
  const severity = SEVERITIES.find((s) => s === minSeverity);
  if (severity === undefined) {
    return BAD_SEVERITY;
  }
  return {
    projectKey: project === "" ? null : project,
    issueType: type,
    minSeverity: severity,
    showDismissed: showDismissed === true,
  };
}

/**
 * Checks a story type name as typed.
 *
 * @param value The name as received.
 * @returns The trimmed name, null when empty, or undefined when invalid.
 */
export function parseIssueType(value: unknown): string | null | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const name = value.trim();
  if (name === "") {
    return null;
  }
  // 255 is the column size.
  // eslint-disable-next-line no-control-regex
  return name.length > 255 || /[\u0000-\u001f]/.test(name) ? undefined : name;
}
