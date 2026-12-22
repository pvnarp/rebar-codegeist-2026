import { ForgeSQLAPIError, errorCodes, migrationRunner, sql } from "@forge/sql";

/**
 * Schema changes in order. Each is idempotent, so a retry or a second run
 * is safe. Never edit a migration that has shipped; add a new one.
 */
const MIGRATIONS: readonly (readonly [name: string, statement: string])[] = [
  [
    "v001_create_model",
    `CREATE TABLE IF NOT EXISTS model (
      page_id VARCHAR(32) PRIMARY KEY,
      page_title VARCHAR(255) NOT NULL,
      page_version INT NOT NULL,
      notes TEXT NOT NULL,
      created_by VARCHAR(128) NOT NULL,
      created_at DATETIME NOT NULL
    )`,
  ],
  [
    "v002_create_sentence",
    `CREATE TABLE IF NOT EXISTS sentence (
      page_id VARCHAR(32) NOT NULL,
      position INT NOT NULL,
      sid VARCHAR(16) NOT NULL,
      text TEXT NOT NULL,
      PRIMARY KEY (page_id, position)
    )`,
  ],
  [
    "v003_create_threat",
    `CREATE TABLE IF NOT EXISTS threat (
      page_id VARCHAR(32) NOT NULL,
      threat_id VARCHAR(64) NOT NULL,
      stride CHAR(1) NOT NULL,
      severity VARCHAR(16) NOT NULL,
      source_sids TEXT NOT NULL,
      body TEXT NOT NULL,
      origin VARCHAR(16) NOT NULL,
      status VARCHAR(16) NOT NULL,
      dismiss_reason VARCHAR(32),
      reviewed_by VARCHAR(128),
      reviewed_at DATETIME,
      last_seen_version INT NOT NULL,
      PRIMARY KEY (page_id, threat_id)
    )`,
  ],
  [
    "v004_create_event",
    `CREATE TABLE IF NOT EXISTS event (
      id BIGINT AUTO_RANDOM PRIMARY KEY,
      page_id VARCHAR(32) NOT NULL,
      threat_id VARCHAR(64) NOT NULL,
      actor VARCHAR(128) NOT NULL,
      action VARCHAR(32) NOT NULL,
      before_status VARCHAR(16) NOT NULL,
      after_status VARCHAR(16) NOT NULL,
      reason VARCHAR(32),
      at DATETIME NOT NULL,
      KEY event_page (page_id, threat_id)
    )`,
  ],
  [
    "v005_create_jira_target",
    `CREATE TABLE IF NOT EXISTS jira_target (
      page_id VARCHAR(32) PRIMARY KEY,
      project_key VARCHAR(32) NOT NULL,
      epic_key VARCHAR(64),
      updated_by VARCHAR(128) NOT NULL,
      updated_at DATETIME NOT NULL
    )`,
  ],
  [
    "v006_create_story",
    `CREATE TABLE IF NOT EXISTS story (
      page_id VARCHAR(32) NOT NULL,
      threat_id VARCHAR(64) NOT NULL,
      issue_id VARCHAR(32) NOT NULL,
      issue_key VARCHAR(64) NOT NULL,
      created_by VARCHAR(128) NOT NULL,
      created_at DATETIME NOT NULL,
      PRIMARY KEY (page_id, threat_id)
    )`,
  ],
  [
    "v007_create_ai_job",
    `CREATE TABLE IF NOT EXISTS ai_job (
      page_id VARCHAR(32) PRIMARY KEY,
      page_version INT NOT NULL,
      text_hash CHAR(64) NOT NULL,
      prompt_version VARCHAR(32) NOT NULL,
      status VARCHAR(16) NOT NULL,
      threat_count INT NOT NULL,
      message TEXT,
      requested_by VARCHAR(128) NOT NULL,
      updated_at DATETIME NOT NULL
    )`,
  ],
  [
    "v008_create_ai_usage",
    `CREATE TABLE IF NOT EXISTS ai_usage (
      day DATE PRIMARY KEY,
      runs INT NOT NULL
    )`,
  ],
  [
    "v009_create_story_status",
    `CREATE TABLE IF NOT EXISTS story_status (
      issue_id VARCHAR(32) PRIMARY KEY,
      category VARCHAR(16) NOT NULL,
      name VARCHAR(255),
      updated_at DATETIME NOT NULL
    )`,
  ],
  [
    "v010_index_story_issue",
    "CREATE INDEX IF NOT EXISTS story_issue ON story (issue_id)",
  ],
  [
    "v011_create_system_model",
    `CREATE TABLE IF NOT EXISTS system_model (
      page_id VARCHAR(32) PRIMARY KEY,
      page_version INT NOT NULL,
      text_hash CHAR(64) NOT NULL,
      prompt_version VARCHAR(32) NOT NULL,
      status VARCHAR(16) NOT NULL,
      boundaries TEXT NOT NULL,
      assumptions TEXT NOT NULL,
      message TEXT,
      updated_at DATETIME NOT NULL
    )`,
  ],
  [
    "v012_create_component",
    `CREATE TABLE IF NOT EXISTS component (
      page_id VARCHAR(32) NOT NULL,
      text_hash CHAR(64) NOT NULL,
      position INT NOT NULL,
      component_id VARCHAR(16) NOT NULL,
      name VARCHAR(255) NOT NULL,
      kind VARCHAR(16) NOT NULL,
      boundary_id VARCHAR(16),
      source_sids TEXT NOT NULL,
      PRIMARY KEY (page_id, text_hash, position)
    )`,
  ],
  [
    "v013_create_flow",
    `CREATE TABLE IF NOT EXISTS flow (
      page_id VARCHAR(32) NOT NULL,
      text_hash CHAR(64) NOT NULL,
      position INT NOT NULL,
      flow_id VARCHAR(16) NOT NULL,
      from_id VARCHAR(16) NOT NULL,
      to_id VARCHAR(16) NOT NULL,
      data VARCHAR(255) NOT NULL,
      crosses_boundary BOOLEAN NOT NULL,
      source_sids TEXT NOT NULL,
      PRIMARY KEY (page_id, text_hash, position)
    )`,
  ],
  [
    "v014_create_settings",
    `CREATE TABLE IF NOT EXISTS settings (
      id TINYINT PRIMARY KEY,
      jira_project_key VARCHAR(32),
      issue_type VARCHAR(255),
      min_severity VARCHAR(16) NOT NULL,
      show_dismissed BOOLEAN NOT NULL,
      updated_by VARCHAR(128) NOT NULL,
      updated_at DATETIME NOT NULL
    )`,
  ],
  [
    "v015_add_jira_target_issue_type",
    "ALTER TABLE jira_target ADD COLUMN IF NOT EXISTS issue_type VARCHAR(255)",
  ],
  [
    "v016_add_event_before_text",
    "ALTER TABLE event ADD COLUMN IF NOT EXISTS before_text TEXT",
  ],
  [
    "v017_add_event_after_text",
    "ALTER TABLE event ADD COLUMN IF NOT EXISTS after_text TEXT",
  ],
  // Parts and flows keyed by the AI pass that made them, not only by the
  // page text: two section passes over the same text must never share
  // rows. They replace `component` and `flow`, which stay unused because
  // a primary key can't be changed in place.
  [
    "v018_create_model_component",
    `CREATE TABLE IF NOT EXISTS model_component (
      page_id VARCHAR(32) NOT NULL,
      text_hash CHAR(64) NOT NULL,
      job_version VARCHAR(32) NOT NULL,
      position INT NOT NULL,
      component_id VARCHAR(16) NOT NULL,
      name VARCHAR(255) NOT NULL,
      kind VARCHAR(16) NOT NULL,
      boundary_id VARCHAR(16),
      source_sids TEXT NOT NULL,
      PRIMARY KEY (page_id, text_hash, job_version, position)
    )`,
  ],
  [
    "v019_create_model_flow",
    `CREATE TABLE IF NOT EXISTS model_flow (
      page_id VARCHAR(32) NOT NULL,
      text_hash CHAR(64) NOT NULL,
      job_version VARCHAR(32) NOT NULL,
      position INT NOT NULL,
      flow_id VARCHAR(16) NOT NULL,
      from_id VARCHAR(16) NOT NULL,
      to_id VARCHAR(16) NOT NULL,
      data VARCHAR(255) NOT NULL,
      crosses_boundary BOOLEAN NOT NULL,
      source_sids TEXT NOT NULL,
      PRIMARY KEY (page_id, text_hash, job_version, position)
    )`,
  ],
  [
    "v020_add_system_model_job_version",
    "ALTER TABLE system_model ADD COLUMN IF NOT EXISTS job_version VARCHAR(32)",
  ],
  // The second look after a page edit: what changed since the reviewed
  // model (base_hash), and the new version's model to draft from.
  [
    "v021_create_drift",
    `CREATE TABLE IF NOT EXISTS drift (
      page_id VARCHAR(32) PRIMARY KEY,
      page_version INT NOT NULL,
      text_hash CHAR(64) NOT NULL,
      base_hash CHAR(64) NOT NULL,
      status VARCHAR(16) NOT NULL,
      changes TEXT NOT NULL,
      removed_quotes TEXT NOT NULL,
      model MEDIUMTEXT,
      message TEXT,
      updated_at DATETIME NOT NULL
    )`,
  ],
  // Each page's AI runs per day and its latest, for the per-page
  // cooldown and daily cap.
  [
    "v022_create_ai_page_usage",
    `CREATE TABLE IF NOT EXISTS ai_page_usage (
      page_id VARCHAR(32) NOT NULL,
      day DATE NOT NULL,
      runs INT NOT NULL,
      last_run_at DATETIME NOT NULL,
      PRIMARY KEY (page_id, day)
    )`,
  ],
  // When an AI pass was asked for, so the macro can show how long it has run.
  [
    "v023_add_ai_job_requested_at",
    "ALTER TABLE ai_job ADD COLUMN IF NOT EXISTS requested_at DATETIME",
  ],
  // The reviewer's time zone at the review, so every reader sees the same
  // accepted day. Older rows have none and show the day in UTC.
  [
    "v024_add_threat_reviewed_zone",
    "ALTER TABLE threat ADD COLUMN IF NOT EXISTS reviewed_zone VARCHAR(64)",
  ],
  // A threat the Jira story panel asked to open, kept for one person and
  // one page until the macro on that page takes it. A Confluence macro
  // can't read its page's address, so the link's threat comes this way.
  [
    "v025_create_open_request",
    `CREATE TABLE IF NOT EXISTS open_request (
      account_id VARCHAR(128) NOT NULL,
      page_id VARCHAR(32) NOT NULL,
      threat_id VARCHAR(64) NOT NULL,
      created_at DATETIME NOT NULL,
      PRIMARY KEY (account_id, page_id)
    )`,
  ],
];

for (const [name, statement] of MIGRATIONS) {
  migrationRunner.enqueue(name, statement);
}

/**
 * How the database reports a schema older than the code: a table not
 * created yet, or a column a later migration adds. Forge SQL puts these
 * under `debug` in the error's context; the top-level message is generic.
 */
const SCHEMA_BEHIND_CODES = new Set(["ER_NO_SUCH_TABLE", "ER_BAD_FIELD_ERROR"]);
const SCHEMA_BEHIND_ERRNOS = new Set([1146, 1054]);
const SCHEMA_BEHIND_TEXT =
  /^(Table '[^']+' doesn't exist|Unknown column '[^']+' in '[^']+')$/;

/**
 * Applies any pending migrations. The install and upgrade trigger calls
 * this, and the store calls it again only when a table is missing.
 *
 * @returns Resolves when the schema is current.
 */
export async function migrate(): Promise<void> {
  const applied = await migrationRunner.run();
  if (applied.length > 0) {
    console.info(`Applied migrations: ${applied.join(", ")}`);
  }
}

/**
 * Runs a store operation. If a table or column is missing, because the
 * install or upgrade trigger failed or hasn't run yet, it applies the
 * migrations and tries the operation once more. Each store operation is safe to repeat: its
 * writes are upserts or a delete and reinsert, and a review logs its
 * event before it changes the threat.
 *
 * If a column is still missing after that, the runner has a migration
 * recorded as applied that didn't take, and won't run it again. Then
 * the add-column migrations run directly, as each is idempotent, and
 * the operation is tried a last time.
 *
 * @param operation The store operation.
 * @returns What the operation returns.
 */
export async function withSchema<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!isSchemaBehind(error)) {
      throw error;
    }
    await migrate();
  }
  try {
    return await operation();
  } catch (error) {
    if (!isMissingColumn(error)) {
      throw error;
    }
    for (const statement of ADD_COLUMNS) {
      await sql.executeDDL(statement);
    }
    return operation();
  }
}

/** The migrations that add a column, all `ADD COLUMN IF NOT EXISTS`. */
const ADD_COLUMNS = MIGRATIONS.map(([, statement]) => statement).filter(
  (statement) => statement.includes(" ADD COLUMN IF NOT EXISTS "),
);

function debugOf(
  error: unknown,
): { code?: unknown; errno?: unknown; sqlMessage?: unknown } | null {
  if (
    !(error instanceof ForgeSQLAPIError) ||
    error.code !== errorCodes.SQL_EXECUTION_ERROR
  ) {
    return null;
  }
  const { debug } = (error.context ?? {}) as {
    debug?: { code?: unknown; errno?: unknown; sqlMessage?: unknown };
  };
  return debug ?? null;
}

function isMissingColumn(error: unknown): boolean {
  const debug = debugOf(error);
  return (
    debug?.code === "ER_BAD_FIELD_ERROR" ||
    debug?.errno === 1054 ||
    (typeof debug?.sqlMessage === "string" &&
      debug.sqlMessage.startsWith("Unknown column "))
  );
}

function isSchemaBehind(error: unknown): boolean {
  const debug = debugOf(error);
  if (debug === null) {
    return false;
  }
  return (
    (typeof debug.code === "string" && SCHEMA_BEHIND_CODES.has(debug.code)) ||
    (typeof debug.errno === "number" &&
      SCHEMA_BEHIND_ERRNOS.has(debug.errno)) ||
    (typeof debug.sqlMessage === "string" &&
      SCHEMA_BEHIND_TEXT.test(debug.sqlMessage))
  );
}
