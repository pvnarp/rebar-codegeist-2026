import { asApp, asUser, route } from "@forge/api";
import type { ProjectChoice, Severity, StatusCategory } from "../api/types";
import type { AdfBlock } from "./story-body";

/** A Jira refusal with a message that can be shown to the user as is. */
export class JiraError extends Error {
  override readonly name = "JiraError";
}

/**
 * Jira refused one story for its own fields, such as a required field
 * Rebar doesn't fill. Other stories may still go through.
 */
export class StoryRefused extends JiraError {}

/** An issue Jira created. */
export interface CreatedIssue {
  id: string;
  key: string;
}

/** Issue type names to use for a story, best first. */
const STORY_TYPES = ["story", "task"];

interface IssueType {
  id: string;
  name: string;
  subtask: boolean;
  hierarchyLevel?: number;
}

/**
 * Checks that the current user can see a Jira project.
 *
 * @param projectKey The project key, such as `SBX`.
 * @throws JiraError when the project can't be found or read.
 */
export async function checkProject(projectKey: string): Promise<void> {
  const response = await asUser().requestJira(
    route`/rest/api/3/project/${projectKey}`,
    { headers: { Accept: "application/json" } },
  );
  if (!response.ok) {
    console.error(
      `Reading project ${projectKey} failed with ${response.status}`,
    );
    throw new JiraError(
      response.status === 404 || response.status === 403
        ? `Jira has no project ${projectKey} that you can see. Check the key, or ask a Jira admin for access.`
        : jiraTrouble(response.status),
    );
  }
}

/** Jira projects asked for per page: Jira's largest page. */
export const PROJECTS_PER_PAGE = 100;

/**
 * Most pages of projects read. shortcut: stops at 2,000 projects so one
 * welcome load stays a bounded number of calls; raise it, or add a search
 * box, if a site has more.
 */
export const MAX_PROJECT_PAGES = 20;

/**
 * Forge's error when the user hasn't let the app act as them yet. Left
 * uncaught, Forge asks the user to allow access.
 */
const NEEDS_AUTHENTICATION = "NEEDS_AUTHENTICATION_ERR";

/**
 * Lists every Jira project the current user can see, by name, page by
 * page. Jira's own permissions decide which ones; team-managed projects
 * count too.
 *
 * @returns The projects. None when Jira answers 404, which it does when
 *   no project matches. A later page that fails ends the list there.
 * @throws JiraError when the first page can't be read, so the welcome
 *   says why instead of showing an empty list. Forge's own
 *   NEEDS_AUTHENTICATION_ERR is thrown as is, so Forge can ask the user
 *   for access.
 */
export async function listProjects(): Promise<ProjectChoice[]> {
  const projects: ProjectChoice[] = [];
  let startAt = 0;
  for (let page = 0; page < MAX_PROJECT_PAGES; page++) {
    let response: Awaited<ReturnType<ReturnType<typeof asUser>["requestJira"]>>;
    try {
      response = await asUser().requestJira(
        route`/rest/api/3/project/search?orderBy=name&startAt=${String(startAt)}&maxResults=${String(PROJECTS_PER_PAGE)}`,
        { headers: { Accept: "application/json" } },
      );
    } catch (error) {
      console.error("Listing Jira projects failed", error);
      if ((error as { name?: unknown } | null)?.name === NEEDS_AUTHENTICATION) {
        throw error;
      }
      if (page === 0) {
        throw new JiraError(unreachable(error));
      }
      return projects;
    }
    if (!response.ok) {
      console.error(
        `Listing Jira projects failed with ${String(response.status)}: ${(await bodyText(response)).slice(0, 500)}`,
      );
      if (page > 0 || response.status === 404) {
        return projects;
      }
      throw new JiraError(
        response.status === 401
          ? jiraTrouble(401)
          : `Jira didn't list your projects (it answered ${String(response.status)}). Reload the page to try again.`,
      );
    }
    const data = (await response.json()) as {
      values?: unknown;
      isLast?: unknown;
    };
    const values = Array.isArray(data.values) ? data.values : [];
    for (const project of values) {
      const { key, name } = (project ?? {}) as Record<string, unknown>;
      if (typeof key === "string" && typeof name === "string") {
        projects.push({ key, name });
      }
    }
    if (data.isLast !== false || values.length === 0) {
      return projects;
    }
    startAt += values.length;
  }
  return projects;
}

/**
 * Whether the current user is a Jira admin (the Administer Jira global
 * permission). Only they may change Rebar's site settings.
 *
 * @returns True for a Jira admin.
 * @throws JiraError when Jira can't be asked.
 */
export async function isJiraAdmin(): Promise<boolean> {
  const response = await asUser().requestJira(
    route`/rest/api/3/mypermissions?permissions=ADMINISTER`,
    { headers: { Accept: "application/json" } },
  );
  if (!response.ok) {
    console.error(`Reading permissions failed with ${response.status}`);
    throw new JiraError(jiraTrouble(response.status));
  }
  const data = (await response.json()) as {
    permissions?: { ADMINISTER?: { havePermission?: unknown } };
  };
  return data.permissions?.ADMINISTER?.havePermission === true;
}

/**
 * Whether the current user may browse a Jira project. Any failure counts
 * as no, so a story's key is only shown to someone Jira would show it to.
 *
 * @param projectKey The project key, such as `SBX`.
 * @returns True when the user has Browse projects there.
 */
export async function canBrowseProject(projectKey: string): Promise<boolean> {
  try {
    const response = await asUser().requestJira(
      route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=BROWSE_PROJECTS`,
      { headers: { Accept: "application/json" } },
    );
    if (!response.ok) {
      console.error(
        `Reading browse permission for ${projectKey} failed with ${String(response.status)}`,
      );
      return false;
    }
    const data = (await response.json()) as {
      permissions?: { BROWSE_PROJECTS?: { havePermission?: unknown } };
    };
    return data.permissions?.BROWSE_PROJECTS?.havePermission === true;
  } catch (error) {
    console.error(`Reading browse permission for ${projectKey} failed`, error);
    return false;
  }
}

/**
 * Picks the issue type for stories in a project: the set story type when
 * there is one, else Story if the project has one, else Task, else its
 * first standard type.
 *
 * @param projectKey The project key.
 * @param preferred The story type set for the page or the site, by name,
 *   or null for the automatic pick.
 * @returns The issue type id.
 * @throws JiraError when the project has no type a story can use, or not
 *   the set one.
 */
export async function storyIssueType(
  projectKey: string,
  preferred: string | null = null,
): Promise<string> {
  const response = await asUser().requestJira(
    route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`,
    { headers: { Accept: "application/json" } },
  );
  if (!response.ok) {
    console.error(
      `Reading issue types of ${projectKey} failed with ${response.status}`,
    );
    throw new JiraError(
      response.status === 403 || response.status === 404
        ? await cannotCreate(projectKey)
        : jiraTrouble(response.status),
    );
  }
  const data = (await response.json()) as {
    issueTypes?: unknown;
    values?: unknown;
  };
  const types = (
    Array.isArray(data.issueTypes) ? data.issueTypes : data.values
  ) as IssueType[] | undefined;
  const standard = (types ?? []).filter(
    (type) => !type.subtask && (type.hierarchyLevel ?? 0) === 0,
  );
  if (preferred !== null) {
    const wanted = preferred.toLowerCase();
    const match = standard.find((type) => type.name.toLowerCase() === wanted);
    if (match === undefined) {
      throw new JiraError(
        `Jira project ${projectKey} has no story type "${preferred}". Pick another type, or leave it empty to let Rebar choose.`,
      );
    }
    return match.id;
  }
  for (const name of STORY_TYPES) {
    const match = standard.find((type) => type.name.toLowerCase() === name);
    if (match !== undefined) {
      return match.id;
    }
  }
  const first = standard[0];
  if (first === undefined) {
    throw new JiraError(
      `Jira project ${projectKey} has no issue type Rebar can use for stories.`,
    );
  }
  return first.id;
}

/** The Jira priority each Rebar severity becomes, one to one, by name. */
export const PRIORITY_NAMES: Readonly<Record<Severity, string>> = {
  Critical: "Highest",
  High: "High",
  Medium: "Medium",
  Low: "Low",
};

/**
 * The Jira priority id for each severity, picked by exact name from the
 * priorities the project's create screen allows for the story type. A
 * severity whose priority name the site lacks gets none, and neither
 * does any when the priority field isn't on the create screen or Jira
 * can't be read, so Jira uses the project's default priority instead of
 * a wrong one.
 *
 * shortcut: reads the first 200 create fields only; a create screen with
 * more, and priority past them, falls back to the default priority.
 *
 * @param projectKey The project key.
 * @param issueTypeId The story's issue type id.
 * @returns Priority ids by severity, only for the names found.
 */
export async function storyPriorities(
  projectKey: string,
  issueTypeId: string,
): Promise<Partial<Record<Severity, string>>> {
  try {
    const response = await asUser().requestJira(
      route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes/${issueTypeId}?maxResults=200`,
      { headers: { Accept: "application/json" } },
    );
    if (!response.ok) {
      console.error(
        `Reading create fields of ${projectKey} failed with ${String(response.status)}`,
      );
      return {};
    }
    const data = (await response.json()) as {
      fields?: unknown;
      results?: unknown;
    };
    const fields = (Array.isArray(data.fields) ? data.fields : data.results) as
      { fieldId?: unknown; allowedValues?: unknown }[] | undefined;
    const priority = (fields ?? []).find((f) => f.fieldId === "priority");
    const allowed = Array.isArray(priority?.allowedValues)
      ? (priority.allowedValues as { id?: unknown; name?: unknown }[])
      : [];
    const ids: Partial<Record<Severity, string>> = {};
    for (const [severity, name] of Object.entries(PRIORITY_NAMES)) {
      const match = allowed.find((value) => value.name === name);
      if (typeof match?.id === "string") {
        ids[severity as Severity] = match.id;
      }
    }
    return ids;
  } catch (error) {
    console.error(`Reading create fields of ${projectKey} failed`, error);
    return {};
  }
}

/**
 * The issue property every Rebar story carries. Jira shows the story
 * panel only on issues that have it; Rebar never reads it back, because
 * anyone who can edit the issue can change it. Its value is empty, so it
 * tells people who can only see the issue nothing about the page.
 */
export const STORY_PROPERTY = "rebar";

/** What a new story is made of. */
export interface NewStory {
  projectKey: string;
  issueTypeId: string;
  epicKey: string | null;
  summary: string;
  description: AdfBlock;
  /** The Jira priority id; absent leaves the project's default. */
  priorityId?: string;
}

/**
 * Creates one story as the current user.
 *
 * @param story The story's fields.
 * @returns The new issue's id and key.
 * @throws JiraError with Jira's reasons when it refuses the story.
 */
export async function createIssue(story: NewStory): Promise<CreatedIssue> {
  const fields: Record<string, unknown> = {
    project: { key: story.projectKey },
    issuetype: { id: story.issueTypeId },
    summary: story.summary,
    description: story.description,
  };
  if (story.epicKey !== null) {
    fields.parent = { key: story.epicKey };
  }
  if (story.priorityId !== undefined) {
    fields.priority = { id: story.priorityId };
  }
  const response = await asUser().requestJira(route`/rest/api/3/issue`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      fields,
      properties: [{ key: STORY_PROPERTY, value: {} }],
    }),
  });
  if (!response.ok) {
    const reasons = await refusalReasons(response);
    console.error(
      `Creating a story in ${story.projectKey} failed with ${response.status}: ${reasons}`,
    );
    if (response.status === 400 && reasons !== "") {
      throw new StoryRefused(`Jira refused the story: ${reasons}`);
    }
    throw new JiraError(
      response.status === 403
        ? await cannotCreate(story.projectKey)
        : jiraTrouble(response.status),
    );
  }
  const created = (await response.json()) as { id?: unknown; key?: unknown };
  if (typeof created.id !== "string" || typeof created.key !== "string") {
    throw new JiraError("Jira created a story but didn't say which one.");
  }
  return { id: created.id, key: created.key };
}

/**
 * Jira's reasons for a 400, as one line: its error messages and the
 * message for each field it refused.
 */
async function refusalReasons(response: {
  text: () => Promise<string>;
}): Promise<string> {
  try {
    const body = JSON.parse(await response.text()) as {
      errorMessages?: unknown;
      errors?: unknown;
    };
    const messages = Array.isArray(body.errorMessages)
      ? body.errorMessages.filter((m): m is string => typeof m === "string")
      : [];
    const fieldErrors =
      typeof body.errors === "object" && body.errors !== null
        ? Object.entries(body.errors as Record<string, unknown>).map(
            ([field, message]) => `${field}: ${String(message)}`,
          )
        : [];
    return [...messages, ...fieldErrors].join("; ");
  } catch {
    return "";
  }
}

/**
 * Says the user can't create issues in a project, and who can fix it: the
 * project's lead by name when Jira gives one, and a Jira admin.
 *
 * @param projectKey The project key.
 * @returns The message to show.
 */
async function cannotCreate(projectKey: string): Promise<string> {
  const lead = await projectLead(projectKey);
  const who =
    lead === null
      ? "a Jira admin"
      : `the project lead, ${lead}, or a Jira admin`;
  return `You can't create issues in Jira project ${projectKey}. Ask ${who} to give you the Create issues permission.`;
}

/**
 * The display name of a project's lead, read as the user. Jira includes
 * the lead in the project details by default.
 *
 * @param projectKey The project key.
 * @returns The name, or null when Jira doesn't give one.
 */
async function projectLead(projectKey: string): Promise<string | null> {
  try {
    const response = await asUser().requestJira(
      route`/rest/api/3/project/${projectKey}`,
      { headers: { Accept: "application/json" } },
    );
    if (!response.ok) {
      return null;
    }
    const data = (await response.json()) as {
      lead?: { displayName?: unknown };
    };
    const name = data.lead?.displayName;
    return typeof name === "string" && name.trim() !== ""
      ? name.trim().slice(0, 255)
      : null;
  } catch (error) {
    console.error(`Reading the lead of ${projectKey} failed`, error);
    return null;
  }
}

/**
 * Says Rebar couldn't reach Jira at all, with Forge's reason code when
 * there is one.
 */
function unreachable(error: unknown): string {
  const code = (error as { errorCode?: unknown } | null)?.errorCode;
  const reason =
    typeof code === "string" && /^[\w.-]{1,80}$/.test(code)
      ? ` (Forge said ${code})`
      : "";
  return `Rebar couldn't reach Jira to list your projects${reason}. If Rebar isn't installed in Jira on this site, ask an organization admin to install it there, then reload this page.`;
}

/** A response body for the log, or "" when it can't be read. */
async function bodyText(response: {
  text?: () => Promise<string>;
}): Promise<string> {
  try {
    return (await response.text?.()) ?? "";
  } catch {
    return "";
  }
}

function jiraTrouble(status: number): string {
  return status === 401
    ? "Rebar couldn't sign in to Jira as you. Reload the page and try again."
    : "Jira didn't answer as expected. Try again in a moment.";
}

/** A story's status as Jira reports it. */
export interface IssueStatus {
  category: StatusCategory;
  name: string | null;
}

const CATEGORIES: readonly StatusCategory[] = ["new", "indeterminate", "done"];

/**
 * Reads an issue status from Jira's shape of it, as found in issue events
 * and search results.
 *
 * @param status The `status` field, not yet checked.
 * @returns The status, or null when it isn't one Rebar knows.
 */
export function parseStatus(status: unknown): IssueStatus | null {
  const { name, statusCategory } =
    typeof status === "object" && status !== null
      ? (status as { name?: unknown; statusCategory?: { key?: unknown } })
      : {};
  const category = CATEGORIES.find((key) => key === statusCategory?.key);
  if (category === undefined) {
    return null;
  }
  return {
    category,
    name: typeof name === "string" && name !== "" ? name.slice(0, 255) : null,
  };
}

/**
 * Reads the statuses of up to 100 issues, as the app, for the scheduled
 * catch-up. It reads status only.
 *
 * @param issueIds Jira issue ids.
 * @returns The status of each issue Jira returned, by id.
 */
export async function readStatuses(
  issueIds: readonly string[],
): Promise<Map<string, IssueStatus>> {
  const ids = issueIds.filter((id) => /^\d+$/.test(id)).slice(0, 100);
  const statuses = new Map<string, IssueStatus>();
  if (ids.length === 0) {
    return statuses;
  }
  const response = await asApp().requestJira(route`/rest/api/3/search/jql`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      jql: `id in (${ids.join(", ")})`,
      fields: ["status"],
      maxResults: ids.length,
    }),
  });
  if (!response.ok) {
    throw new JiraError(
      `Reading story statuses failed with ${String(response.status)}`,
    );
  }
  const data = (await response.json()) as { issues?: unknown };
  for (const issue of Array.isArray(data.issues) ? data.issues : []) {
    const { id, fields } = (issue ?? {}) as {
      id?: unknown;
      fields?: { status?: unknown };
    };
    const status = parseStatus(fields?.status);
    if (typeof id === "string" && status !== null) {
      statuses.set(id, status);
    }
  }
  return statuses;
}
