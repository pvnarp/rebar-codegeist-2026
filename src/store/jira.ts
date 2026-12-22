import { sql, type UpdateQueryResponse } from "@forge/sql";
import type { JiraTarget, StatusCategory, Story } from "../api/types";
import type { CreatedIssue } from "../jira/issues";
import { withSchema } from "./schema";
import { toSqlTime } from "./time";

interface TargetRow {
  project_key: string;
  epic_key: string | null;
  issue_type?: string | null;
}

interface StoryRow {
  threat_id: string;
  issue_id: string;
  issue_key: string;
  category: StatusCategory | null;
  name: string | null;
}

/**
 * Loads where a page's stories go.
 *
 * @param pageId The Confluence content id.
 * @returns The Jira target, or null when nobody has set one.
 */
export function loadTarget(pageId: string): Promise<JiraTarget | null> {
  return withSchema(async () => {
    const result = await sql
      .prepare<TargetRow>(
        "SELECT project_key, epic_key, issue_type FROM jira_target WHERE page_id = ?",
      )
      .bindParams(pageId)
      .execute();
    const row = result.rows[0];
    if (row === undefined) {
      return null;
    }
    const target: JiraTarget = {
      projectKey: row.project_key,
      epicKey: row.epic_key,
    };
    if (typeof row.issue_type === "string" && row.issue_type !== "") {
      target.issueType = row.issue_type;
    }
    return target;
  });
}

/**
 * Sets the story type of a page's stories. The welcome sets it on the
 * sample page; the macro's own Jira form leaves it as it is.
 *
 * @param pageId The Confluence content id.
 * @param issueType The issue type name, or null for the automatic pick.
 */
export function saveTargetIssueType(
  pageId: string,
  issueType: string | null,
): Promise<void> {
  return withSchema(async () => {
    await sql
      .prepare("UPDATE jira_target SET issue_type = ? WHERE page_id = ?")
      .bindParams(issueType, pageId)
      .execute();
  });
}

/**
 * Sets where a page's stories go.
 *
 * @param pageId The Confluence content id.
 * @param target The Jira project and epic.
 * @param actor Account id of the person who set it.
 * @param now The time of the change.
 */
export function saveTarget(
  pageId: string,
  target: JiraTarget,
  actor: string,
  now: Date,
): Promise<void> {
  return withSchema(async () => {
    await sql
      .prepare(
        `INSERT INTO jira_target (page_id, project_key, epic_key, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE project_key = VALUES(project_key),
           epic_key = VALUES(epic_key), updated_by = VALUES(updated_by),
           updated_at = VALUES(updated_at)`,
      )
      .bindParams(
        pageId,
        target.projectKey,
        target.epicKey,
        actor,
        toSqlTime(now),
      )
      .execute();
  });
}

/**
 * The Jira project this site last used for Rebar stories: the project of
 * the newest story Rebar created, else of the newest page target set.
 *
 * shortcut: a story's project is read from its key as Rebar created it,
 * so a story moved to another project since still counts for its first.
 *
 * @returns The project key, or null when Rebar has made no stories and
 *   no page has a target.
 */
export function lastStoryProject(): Promise<string | null> {
  return withSchema(async () => {
    const story = await sql
      .prepare<{ issue_key: string }>(
        `SELECT issue_key FROM story WHERE issue_id <> ''
         ORDER BY created_at DESC LIMIT 1`,
      )
      .execute();
    const key = /^([A-Z][A-Z0-9_]*)-\d+$/.exec(
      story.rows[0]?.issue_key ?? "",
    )?.[1];
    if (key !== undefined) {
      return key;
    }
    const target = await sql
      .prepare<{ project_key: string }>(
        "SELECT project_key FROM jira_target ORDER BY updated_at DESC LIMIT 1",
      )
      .execute();
    return target.rows[0]?.project_key ?? null;
  });
}

/**
 * Loads the stories created for a page's threats.
 *
 * @param pageId The Confluence content id.
 * @returns Each story by the id of its threat.
 */
export function loadStories(pageId: string): Promise<Map<string, Story>> {
  return withSchema(async () => {
    const result = await sql
      .prepare<StoryRow>(
        `SELECT s.threat_id, s.issue_id, s.issue_key, st.category, st.name
         FROM story s LEFT JOIN story_status st ON st.issue_id = s.issue_id
         WHERE s.page_id = ? AND s.issue_id <> ''`,
      )
      .bindParams(pageId)
      .execute();
    return new Map(
      result.rows.map((row) => [
        row.threat_id,
        {
          id: row.issue_id,
          key: row.issue_key,
          status: row.category ?? "new",
          statusName: row.name,
        },
      ]),
    );
  });
}

/**
 * How long a claim may wait for its story before another click may take
 * it over: well past the resolver's 25 second limit, so a live claim is
 * never taken.
 */
export const CLAIM_TIMEOUT_MS = 60_000;

/**
 * Claims a threat for one story before Jira is asked to create it, so two
 * clicks at the same moment create one story. The claim is a story row
 * with no issue yet; the table's key on page and threat lets only one
 * click insert it. A claim left by a click that died is taken over once
 * it is older than CLAIM_TIMEOUT_MS.
 *
 * @param pageId The Confluence content id.
 * @param threatId The threat the story is for.
 * @param actor Account id of the person creating it.
 * @param now The time of the click.
 * @returns False when the threat has a story or another click has it.
 */
export function claimStory(
  pageId: string,
  threatId: string,
  actor: string,
  now: Date,
): Promise<boolean> {
  return withSchema(async () => {
    await sql
      .prepare(
        `DELETE FROM story WHERE page_id = ? AND threat_id = ?
           AND issue_id = '' AND created_at < ?`,
      )
      .bindParams(
        pageId,
        threatId,
        toSqlTime(new Date(now.getTime() - CLAIM_TIMEOUT_MS)),
      )
      .execute();
    const result = await sql
      .prepare<UpdateQueryResponse>(
        `INSERT IGNORE INTO story (page_id, threat_id, issue_id, issue_key, created_by, created_at)
         VALUES (?, ?, '', '', ?, ?)`,
      )
      .bindParams(pageId, threatId, actor, toSqlTime(now))
      .execute();
    return result.rows.affectedRows === 1;
  });
}

/**
 * Lets go of a claim whose story Jira didn't create, so the next click
 * can try again. A saved story is never removed.
 *
 * @param pageId The Confluence content id.
 * @param threatId The threat the story was for.
 */
export function releaseStory(pageId: string, threatId: string): Promise<void> {
  return withSchema(async () => {
    await sql
      .prepare(
        "DELETE FROM story WHERE page_id = ? AND threat_id = ? AND issue_id = ''",
      )
      .bindParams(pageId, threatId)
      .execute();
  });
}

/**
 * Records the story created for a threat, and logs it as an event. The
 * story is saved first, so a story is never created twice for a threat
 * even if the event can't be written.
 *
 * @param pageId The Confluence content id.
 * @param threatId The threat the story is for.
 * @param issue The issue Jira created.
 * @param actor Account id of the person who created it.
 * @param now The time it was created.
 */
export function saveStory(
  pageId: string,
  threatId: string,
  issue: CreatedIssue,
  actor: string,
  now: Date,
): Promise<void> {
  return withSchema(async () => {
    const at = toSqlTime(now);
    await sql
      .prepare(
        `INSERT INTO story (page_id, threat_id, issue_id, issue_key, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE issue_id = VALUES(issue_id),
           issue_key = VALUES(issue_key)`,
      )
      .bindParams(pageId, threatId, issue.id, issue.key, actor, at)
      .execute();
    await sql
      .prepare(
        `INSERT INTO story_status (issue_id, category, name, updated_at)
         VALUES (?, 'new', NULL, ?)
         ON DUPLICATE KEY UPDATE issue_id = issue_id`,
      )
      .bindParams(issue.id, at)
      .execute();
    await sql
      .prepare(
        `INSERT INTO event (page_id, threat_id, actor, action, before_status,
           after_status, reason, at) VALUES (?, ?, ?, 'create_story', 'accepted',
           'accepted', NULL, ?)`,
      )
      .bindParams(pageId, threatId, actor, at)
      .execute();
  });
}

/**
 * Records a story's latest status. Issues that aren't Rebar stories are
 * ignored, so events for every other issue on the site cost one read.
 *
 * @param issueId The Jira issue id.
 * @param category The status category.
 * @param name The status name.
 * @param now The time of the change.
 * @returns False when the issue isn't a Rebar story.
 */
export function saveStoryStatus(
  issueId: string,
  category: StatusCategory,
  name: string | null,
  now: Date,
): Promise<boolean> {
  return withSchema(async () => {
    if (!(await isStory(issueId))) {
      return false;
    }
    await sql
      .prepare(
        `INSERT INTO story_status (issue_id, category, name, updated_at)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE category = VALUES(category),
           name = VALUES(name), updated_at = VALUES(updated_at)`,
      )
      .bindParams(issueId, category, name, toSqlTime(now))
      .execute();
    return true;
  });
}

/**
 * Forgets a story whose issue was deleted, so its threat can get a new
 * one. The event log keeps the record that it was created.
 *
 * @param issueId The Jira issue id.
 * @returns False when the issue wasn't a Rebar story.
 */
export function forgetStory(issueId: string): Promise<boolean> {
  return withSchema(async () => {
    if (!(await isStory(issueId))) {
      return false;
    }
    await sql
      .prepare("DELETE FROM story WHERE issue_id = ?")
      .bindParams(issueId)
      .execute();
    await sql
      .prepare("DELETE FROM story_status WHERE issue_id = ?")
      .bindParams(issueId)
      .execute();
    return true;
  });
}

/**
 * Lists the issue ids of stories that aren't done, oldest status first,
 * for the scheduled catch-up.
 *
 * @param limit Most ids to return.
 * @returns The issue ids.
 */
export function unfinishedStories(limit: number): Promise<string[]> {
  return withSchema(async () => {
    const result = await sql
      .prepare<{ issue_id: string }>(
        `SELECT s.issue_id FROM story s
         LEFT JOIN story_status st ON st.issue_id = s.issue_id
         WHERE st.category IS NULL OR st.category <> 'done'
         ORDER BY st.updated_at LIMIT ${String(Math.max(1, Math.floor(limit)))}`,
      )
      .execute();
    return result.rows.map(({ issue_id }) => issue_id);
  });
}

/** How many accepted threats a page has, and how many are still open. */
export interface OpenCount {
  accepted: number;
  open: number;
  /** Open threats of high or critical severity. */
  openHigh: number;
}

/**
 * Counts a page's accepted threats and those still open: accepted with no
 * story, or with a story that isn't done.
 *
 * @param pageId The Confluence content id.
 * @returns The counts.
 */
export function countOpen(pageId: string): Promise<OpenCount> {
  return withSchema(async () => {
    const result = await sql
      .prepare<{
        accepted: number | string | null;
        open: number | string | null;
        open_high: number | string | null;
      }>(
        `SELECT COUNT(*) AS accepted,
           SUM(CASE WHEN st.category IS NULL OR st.category <> 'done' THEN 1 ELSE 0 END) AS open,
           SUM(CASE WHEN (st.category IS NULL OR st.category <> 'done')
             AND t.severity IN ('High', 'Critical') THEN 1 ELSE 0 END) AS open_high
         FROM threat t
         LEFT JOIN story s ON s.page_id = t.page_id AND s.threat_id = t.threat_id
         LEFT JOIN story_status st ON st.issue_id = s.issue_id
         WHERE t.page_id = ? AND t.status IN ('accepted', 'edited')`,
      )
      .bindParams(pageId)
      .execute();
    const row = result.rows[0];
    return {
      accepted: Number(row?.accepted ?? 0),
      open: Number(row?.open ?? 0),
      openHigh: Number(row?.open_high ?? 0),
    };
  });
}

/** How many threats a page has in all, and how many have a Jira story. */
export interface PageCount {
  threats: number;
  stories: number;
}

/**
 * Counts a page's threats, every status, as the macro's card counts them,
 * and the stories Rebar created for them.
 *
 * @param pageId The Confluence content id.
 * @returns The counts.
 */
export function countPage(pageId: string): Promise<PageCount> {
  return withSchema(async () => {
    const result = await sql
      .prepare<{
        threats: number | string | null;
        stories: number | string | null;
      }>(
        `SELECT
           (SELECT COUNT(*) FROM threat WHERE page_id = ?) AS threats,
           (SELECT COUNT(*) FROM story WHERE page_id = ? AND issue_id <> '') AS stories`,
      )
      .bindParams(pageId, pageId)
      .execute();
    const row = result.rows[0];
    return {
      threats: Number(row?.threats ?? 0),
      stories: Number(row?.stories ?? 0),
    };
  });
}

async function isStory(issueId: string): Promise<boolean> {
  const result = await sql
    .prepare<{ issue_id: string }>(
      "SELECT issue_id FROM story WHERE issue_id = ? LIMIT 1",
    )
    .bindParams(issueId)
    .execute();
  return result.rows.length > 0;
}
