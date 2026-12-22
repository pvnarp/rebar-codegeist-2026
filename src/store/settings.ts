import { sql } from "@forge/sql";
import { SEVERITIES, type Settings, type Severity } from "../api/types";
import { withSchema } from "./schema";
import { toSqlTime } from "./time";

/** The settings before a Jira admin has saved any, from the product doc. */
export const DEFAULT_SETTINGS: Settings = {
  projectKey: null,
  issueType: null,
  minSeverity: "Medium",
  showDismissed: false,
};

/** The settings are one row; this is its id. */
const ROW_ID = 1;

interface SettingsRow {
  jira_project_key: string | null;
  issue_type: string | null;
  min_severity: string;
  show_dismissed: number | boolean;
}

/**
 * Loads the site settings.
 *
 * @returns The saved settings, or the defaults when none are saved.
 */
export function loadSettings(): Promise<Settings> {
  return withSchema(async () => {
    const result = await sql
      .prepare<SettingsRow>(
        `SELECT jira_project_key, issue_type, min_severity, show_dismissed
         FROM settings WHERE id = ?`,
      )
      .bindParams(ROW_ID)
      .execute();
    const row = result.rows[0];
    if (row === undefined) {
      return DEFAULT_SETTINGS;
    }
    const minSeverity = SEVERITIES.find((s) => s === row.min_severity);
    return {
      projectKey: row.jira_project_key === "" ? null : row.jira_project_key,
      issueType: row.issue_type === "" ? null : row.issue_type,
      minSeverity: minSeverity ?? DEFAULT_SETTINGS.minSeverity,
      // MySQL returns BOOLEAN as TINYINT.
      showDismissed: Boolean(row.show_dismissed),
    };
  });
}

/**
 * Saves the site settings.
 *
 * @param settings The settings, already checked.
 * @param actor Account id of the admin who saved them.
 * @param now The time of the change.
 */
export function saveSettings(
  settings: Settings,
  actor: string,
  now: Date,
): Promise<void> {
  return withSchema(async () => {
    await sql
      .prepare(
        `INSERT INTO settings (id, jira_project_key, issue_type, min_severity, show_dismissed, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE jira_project_key = VALUES(jira_project_key),
           issue_type = VALUES(issue_type), min_severity = VALUES(min_severity),
           show_dismissed = VALUES(show_dismissed), updated_by = VALUES(updated_by),
           updated_at = VALUES(updated_at)`,
      )
      .bindParams(
        ROW_ID,
        settings.projectKey,
        settings.issueType,
        settings.minSeverity satisfies Severity,
        settings.showDismissed,
        actor,
        toSqlTime(now),
      )
      .execute();
  });
}
