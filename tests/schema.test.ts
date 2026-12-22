import { beforeEach, describe, expect, it, vi } from "vitest";

const forge = vi.hoisted(() => {
  /** Mirrors the error class Forge SQL throws for a failed statement. */
  class ForgeSQLAPIError extends Error {
    constructor(
      readonly code: string,
      message: string,
      readonly context: Record<string, unknown> = {},
    ) {
      super(message);
    }
  }
  return {
    ForgeSQLAPIError,
    errorCodes: { SQL_EXECUTION_ERROR: "SQL_EXECUTION_ERROR" },
    sql: { executeDDL: vi.fn<(statement: string) => Promise<unknown>>() },
    migrationRunner: {
      enqueue: vi.fn<(name: string, statement: string) => void>(),
      run: vi.fn<() => Promise<string[]>>(),
    },
  };
});

vi.mock("@forge/sql", (): object => forge);

/** The shape Forge SQL gives a missing table: details under debug. */
const missingTable = (): Error =>
  new forge.ForgeSQLAPIError(
    "SQL_EXECUTION_ERROR",
    "Unknown SQL execution error.",
    {
      debug: {
        code: "ER_NO_SUCH_TABLE",
        errno: 1146,
        sqlMessage: "Table 'app.threat' doesn't exist",
      },
    },
  );

describe("the schema", () => {
  beforeEach(() => {
    vi.resetModules();
    forge.migrationRunner.enqueue.mockReset();
    forge.migrationRunner.run.mockReset().mockResolvedValue([]);
    forge.sql.executeDDL.mockReset().mockResolvedValue({ rows: {} });
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  });

  it("queues the migrations in order", async () => {
    await import("../src/store/schema");
    expect(
      forge.migrationRunner.enqueue.mock.calls.map(([name]) => name),
    ).toEqual([
      "v001_create_model",
      "v002_create_sentence",
      "v003_create_threat",
      "v004_create_event",
      "v005_create_jira_target",
      "v006_create_story",
      "v007_create_ai_job",
      "v008_create_ai_usage",
      "v009_create_story_status",
      "v010_index_story_issue",
      "v011_create_system_model",
      "v012_create_component",
      "v013_create_flow",
      "v014_create_settings",
      "v015_add_jira_target_issue_type",
      "v016_add_event_before_text",
      "v017_add_event_after_text",
      "v018_create_model_component",
      "v019_create_model_flow",
      "v020_add_system_model_job_version",
      "v021_create_drift",
      "v022_create_ai_page_usage",
      "v023_add_ai_job_requested_at",
      "v024_add_threat_reviewed_zone",
      "v025_create_open_request",
    ]);
  });

  it("runs an operation without migrating when the tables exist", async () => {
    const { withSchema } = await import("../src/store/schema");
    await expect(withSchema(() => Promise.resolve("done"))).resolves.toBe(
      "done",
    );
    expect(forge.migrationRunner.run).not.toHaveBeenCalled();
  });

  it("migrates and tries once more when a table is missing", async () => {
    const { withSchema } = await import("../src/store/schema");
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(missingTable())
      .mockResolvedValueOnce("done");
    await expect(withSchema(operation)).resolves.toBe("done");
    expect(forge.migrationRunner.run).toHaveBeenCalledTimes(1);
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it("migrates and tries once more when a column is missing", async () => {
    // The shape in the development log of 2026-12-09: v023 had not run,
    // so reading ai_job failed and the macro showed its generic error.
    const missingColumn = new forge.ForgeSQLAPIError(
      "SQL_EXECUTION_ERROR",
      "Unknown SQL execution error",
      {
        debug: {
          code: "ER_BAD_FIELD_ERROR",
          errno: 1054,
          sqlMessage: "Unknown column 'requested_at' in 'field list'",
        },
      },
    );
    const { withSchema } = await import("../src/store/schema");
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(missingColumn)
      .mockResolvedValueOnce("done");
    await expect(withSchema(operation)).resolves.toBe("done");
    expect(forge.migrationRunner.run).toHaveBeenCalledTimes(1);
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it("adds the columns directly when the runner says they're applied", async () => {
    // The runner can record v023 as applied while the column is missing;
    // it then runs nothing, so the retry fails the same way.
    const missingColumn = (): Error =>
      new forge.ForgeSQLAPIError(
        "SQL_EXECUTION_ERROR",
        "Unknown SQL execution error",
        {
          debug: {
            code: "ER_BAD_FIELD_ERROR",
            errno: 1054,
            sqlMessage: "Unknown column 'requested_at' in 'field list'",
          },
        },
      );
    const { withSchema } = await import("../src/store/schema");
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(missingColumn())
      .mockRejectedValueOnce(missingColumn())
      .mockResolvedValueOnce("done");
    await expect(withSchema(operation)).resolves.toBe("done");
    expect(forge.migrationRunner.run).toHaveBeenCalledTimes(1);
    expect(
      forge.sql.executeDDL.mock.calls.map(([statement]) => statement),
    ).toEqual([
      "ALTER TABLE jira_target ADD COLUMN IF NOT EXISTS issue_type VARCHAR(255)",
      "ALTER TABLE event ADD COLUMN IF NOT EXISTS before_text TEXT",
      "ALTER TABLE event ADD COLUMN IF NOT EXISTS after_text TEXT",
      "ALTER TABLE system_model ADD COLUMN IF NOT EXISTS job_version VARCHAR(32)",
      "ALTER TABLE ai_job ADD COLUMN IF NOT EXISTS requested_at DATETIME",
      "ALTER TABLE threat ADD COLUMN IF NOT EXISTS reviewed_zone VARCHAR(64)",
    ]);
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it("adds no columns when a table is still missing after migrating", async () => {
    const { withSchema } = await import("../src/store/schema");
    const failure = missingTable();
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(missingTable())
      .mockRejectedValueOnce(failure);
    await expect(withSchema(operation)).rejects.toBe(failure);
    expect(forge.sql.executeDDL).not.toHaveBeenCalled();
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it("passes other SQL errors on without migrating", async () => {
    const { withSchema } = await import("../src/store/schema");
    const failure = new forge.ForgeSQLAPIError(
      "SQL_EXECUTION_ERROR",
      "Unknown SQL execution error.",
      { debug: { code: "ER_DUP_ENTRY", errno: 1062 } },
    );
    await expect(withSchema(() => Promise.reject(failure))).rejects.toBe(
      failure,
    );
    expect(forge.migrationRunner.run).not.toHaveBeenCalled();
  });

  it("passes other errors on without migrating", async () => {
    const { withSchema } = await import("../src/store/schema");
    const failure = new forge.ForgeSQLAPIError(
      "QUERY_TIMED_OUT",
      "The query timed out",
    );
    await expect(withSchema(() => Promise.reject(failure))).rejects.toBe(
      failure,
    );
    expect(forge.migrationRunner.run).not.toHaveBeenCalled();
  });

  it("passes on a failed migration", async () => {
    forge.migrationRunner.run.mockRejectedValueOnce(new Error("rate limited"));
    const { withSchema } = await import("../src/store/schema");
    await expect(
      withSchema(() => Promise.reject(missingTable())),
    ).rejects.toThrow("rate limited");
  });
});
