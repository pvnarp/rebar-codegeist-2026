import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadTarget, saveTargetIssueType } from "../src/store/jira";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
} from "../src/store/settings";

interface Statement {
  query: string;
  params: unknown[];
}

type Reply = (query: string) => unknown[];
const noRows: Reply = () => [];

const db = vi.hoisted(() => ({
  statements: [] as Statement[],
  reply: undefined as Reply | undefined,
}));

vi.mock("@forge/sql", (): object => ({
  sql: {
    prepare: (query: string): object => {
      const statement: Statement = { query, params: [] };
      const prepared = {
        bindParams: (...params: unknown[]): object => {
          statement.params = params;
          return prepared;
        },
        execute: (): Promise<object> => {
          db.statements.push(statement);
          return Promise.resolve({ rows: (db.reply ?? noRows)(query) });
        },
      };
      return prepared;
    },
  },
  migrationRunner: {
    enqueue: (): object => ({}),
    run: (): Promise<string[]> => Promise.resolve([]),
  },
}));

const NOW = new Date("2026-12-05T12:00:00Z");

beforeEach(() => {
  db.statements = [];
  db.reply = noRows;
});

describe("the settings store", () => {
  it("gives the defaults until an admin saves settings", async () => {
    await expect(loadSettings()).resolves.toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.minSeverity).toBe("Medium");
  });

  it("reads back the saved row, with MySQL's TINYINT boolean", async () => {
    db.reply = (): unknown[] => [
      {
        jira_project_key: "SEC",
        issue_type: "Task",
        min_severity: "High",
        show_dismissed: 1,
      },
    ];
    await expect(loadSettings()).resolves.toEqual({
      projectKey: "SEC",
      issueType: "Task",
      minSeverity: "High",
      showDismissed: true,
    });
  });

  it("falls back to Medium for a severity it doesn't know", async () => {
    db.reply = (): unknown[] => [
      {
        jira_project_key: null,
        issue_type: null,
        min_severity: "Severe",
        show_dismissed: 0,
      },
    ];
    await expect(loadSettings()).resolves.toEqual(DEFAULT_SETTINGS);
  });

  it("upserts the one settings row", async () => {
    await saveSettings(
      {
        projectKey: "SEC",
        issueType: null,
        minSeverity: "Low",
        showDismissed: false,
      },
      "acct-1",
      NOW,
    );
    expect(db.statements[0]?.query).toMatch(
      /^INSERT INTO settings[\s\S]*ON DUPLICATE KEY UPDATE/,
    );
    expect(db.statements[0]?.params).toEqual([
      1,
      "SEC",
      null,
      "Low",
      false,
      "acct-1",
      "2026-12-05 12:00:00",
    ]);
  });
});

describe("a page's story type", () => {
  it("is read with the Jira target when set", async () => {
    db.reply = (): unknown[] => [
      { project_key: "SBX", epic_key: null, issue_type: "Task" },
    ];
    await expect(loadTarget("42")).resolves.toEqual({
      projectKey: "SBX",
      epicKey: null,
      issueType: "Task",
    });
  });

  it("is set on its own, so the macro's form leaves it alone", async () => {
    await saveTargetIssueType("42", "Task");
    expect(db.statements[0]?.query).toBe(
      "UPDATE jira_target SET issue_type = ? WHERE page_id = ?",
    );
    expect(db.statements[0]?.params).toEqual(["Task", "42"]);
  });
});
