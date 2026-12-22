import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadDraft } from "../src/store/drafts";
import {
  CLAIM_TIMEOUT_MS,
  claimStory,
  countOpen,
  countPage,
  forgetStory,
  lastStoryProject,
  loadStories,
  loadTarget,
  releaseStory,
  saveStory,
  saveStoryStatus,
  saveTarget,
  unfinishedStories,
} from "../src/store/jira";
import { findStory } from "../src/store/story-source";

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

const NOW = new Date("2026-11-08T12:00:00Z");

const starts = (): string[] =>
  db.statements.map(({ query }) =>
    query.trim().split(/\s+/).slice(0, 3).join(" "),
  );

beforeEach(() => {
  db.statements = [];
  db.reply = noRows;
});

describe("lastStoryProject", () => {
  it("takes the project of the newest story", async () => {
    db.reply = (query): unknown[] =>
      query.includes("FROM story") ? [{ issue_key: "RD-14" }] : [];
    await expect(lastStoryProject()).resolves.toBe("RD");
    expect(db.statements[0]?.query).toMatch(/ORDER BY created_at DESC LIMIT 1/);
    expect(db.statements).toHaveLength(1);
  });

  it("falls back to the newest page target", async () => {
    db.reply = (query): unknown[] =>
      query.includes("FROM jira_target") ? [{ project_key: "SEC" }] : [];
    await expect(lastStoryProject()).resolves.toBe("SEC");
    expect(db.statements[1]?.query).toMatch(/ORDER BY updated_at DESC LIMIT 1/);
  });

  it("is null when Rebar has made no stories and set no target", async () => {
    await expect(lastStoryProject()).resolves.toBeNull();
  });
});

describe("the Jira target", () => {
  it("is null until someone sets it", async () => {
    await expect(loadTarget("42")).resolves.toBeNull();
  });

  it("reads back the project and epic", async () => {
    db.reply = (): unknown[] => [{ project_key: "SBX", epic_key: "SBX-4" }];
    await expect(loadTarget("42")).resolves.toEqual({
      projectKey: "SBX",
      epicKey: "SBX-4",
    });
  });

  it("is upserted per page", async () => {
    await saveTarget("42", { projectKey: "SBX", epicKey: null }, "acct-1", NOW);
    expect(starts()).toEqual(["INSERT INTO jira_target"]);
    expect(db.statements[0]?.query).toMatch(/ON DUPLICATE KEY UPDATE/);
    expect(db.statements[0]?.params).toEqual([
      "42",
      "SBX",
      null,
      "acct-1",
      "2026-11-08 12:00:00",
    ]);
  });
});

describe("stories", () => {
  it("are saved before the event that logs them", async () => {
    await saveStory(
      "42",
      "a-rule",
      { id: "10001", key: "SBX-7" },
      "acct-1",
      NOW,
    );
    expect(starts()).toEqual([
      "INSERT INTO story",
      "INSERT INTO story_status",
      "INSERT INTO event",
    ]);
    expect(db.statements[0]?.params).toEqual([
      "42",
      "a-rule",
      "10001",
      "SBX-7",
      "acct-1",
      "2026-11-08 12:00:00",
    ]);
    expect(db.statements[1]?.params).toEqual(["10001", "2026-11-08 12:00:00"]);
    expect(db.statements[2]?.query).toMatch(/'create_story'/);
  });

  it("load by threat id, with their status", async () => {
    db.reply = (): unknown[] => [
      {
        threat_id: "a-rule",
        issue_id: "10001",
        issue_key: "SBX-7",
        category: "done",
        name: "Shipped",
      },
      {
        threat_id: "b-rule",
        issue_id: "10002",
        issue_key: "SBX-8",
        category: null,
        name: null,
      },
    ];
    const stories = await loadStories("42");
    expect(stories.get("a-rule")).toEqual({
      id: "10001",
      key: "SBX-7",
      status: "done",
      statusName: "Shipped",
    });
    expect(stories.get("b-rule")).toEqual({
      id: "10002",
      key: "SBX-8",
      status: "new",
      statusName: null,
    });
  });

  it("are attached to their threats when a draft loads", async () => {
    db.reply = (query: string): unknown[] => {
      if (query.includes("FROM model")) {
        return [{ page_title: "Design", page_version: 7, notes: "[]" }];
      }
      if (query.includes("FROM story")) {
        return [{ threat_id: "a-rule", issue_key: "SBX-7" }];
      }
      if (query.includes("FROM threat")) {
        return ["a-rule", "b-rule"].map((threat_id) => ({
          threat_id,
          stride: "S",
          severity: "High",
          source_sids: '["s1"]',
          body: JSON.stringify({
            part: "Part",
            title: threat_id,
            attackStory: [],
            likelihood: { level: "low", why: "" },
            impact: { level: "low", why: "" },
            mitigation: "",
            acceptanceCriteria: [],
            quotes: [""],
          }),
          origin: "rule",
          status: "accepted",
          dismiss_reason: null,
          reviewed_by: "acct-1",
          reviewed_at: null,
          last_seen_version: 7,
        }));
      }
      return [];
    };
    const draft = await loadDraft("42");
    expect(
      draft?.threats.map(({ id, story }) => [id, story?.key ?? null]),
    ).toEqual([
      ["a-rule", "SBX-7"],
      ["b-rule", null],
    ]);
  });
});

describe("story claims", () => {
  it("take over a stale claim, then insert one only if none is there", async () => {
    db.reply = (query: string): unknown[] =>
      query.startsWith("INSERT IGNORE")
        ? ({ affectedRows: 1 } as unknown as unknown[])
        : [];
    await expect(claimStory("42", "a-rule", "acct-1", NOW)).resolves.toBe(true);
    expect(starts()).toEqual(["DELETE FROM story", "INSERT IGNORE INTO"]);
    expect(db.statements[0]?.query).toMatch(/issue_id = ''/);
    expect(db.statements[0]?.params).toEqual([
      "42",
      "a-rule",
      "2026-11-08 11:59:00",
    ]);
    expect(CLAIM_TIMEOUT_MS).toBe(60_000);
    expect(db.statements[1]?.params).toEqual([
      "42",
      "a-rule",
      "acct-1",
      "2026-11-08 12:00:00",
    ]);
  });

  it("refuse a threat another click has claimed", async () => {
    db.reply = (): unknown[] => ({ affectedRows: 0 }) as unknown as unknown[];
    await expect(claimStory("42", "a-rule", "acct-1", NOW)).resolves.toBe(
      false,
    );
  });

  it("are let go without touching a saved story", async () => {
    await releaseStory("42", "a-rule");
    expect(db.statements[0]?.query).toMatch(
      /DELETE FROM story WHERE page_id = \? AND threat_id = \? AND issue_id = ''/,
    );
    expect(db.statements[0]?.params).toEqual(["42", "a-rule"]);
  });

  it("are left out when stories load", async () => {
    await loadStories("42");
    expect(db.statements[0]?.query).toMatch(/s\.issue_id <> ''/);
  });
});

describe("story status", () => {
  const isStory =
    (yes: boolean) =>
    (query: string): unknown[] =>
      query.includes("FROM story WHERE issue_id") && yes
        ? [{ issue_id: "10001" }]
        : [];

  it("is saved for a Rebar story", async () => {
    db.reply = isStory(true);
    await expect(
      saveStoryStatus("10001", "indeterminate", "In Review", NOW),
    ).resolves.toBe(true);
    expect(starts()).toEqual([
      "SELECT issue_id FROM",
      "INSERT INTO story_status",
    ]);
    expect(db.statements[1]?.params).toEqual([
      "10001",
      "indeterminate",
      "In Review",
      "2026-11-08 12:00:00",
    ]);
  });

  it("is ignored for any other issue, at the cost of one read", async () => {
    db.reply = isStory(false);
    await expect(saveStoryStatus("555", "done", "Done", NOW)).resolves.toBe(
      false,
    );
    expect(starts()).toEqual(["SELECT issue_id FROM"]);
  });

  it("goes with the story when its issue is deleted", async () => {
    db.reply = isStory(true);
    await expect(forgetStory("10001")).resolves.toBe(true);
    expect(starts()).toEqual([
      "SELECT issue_id FROM",
      "DELETE FROM story",
      "DELETE FROM story_status",
    ]);
  });

  it("lists unfinished stories for the catch-up, with a safe limit", async () => {
    db.reply = (): unknown[] => [{ issue_id: "10001" }];
    await expect(unfinishedStories(100)).resolves.toEqual(["10001"]);
    expect(db.statements[0]?.query).toMatch(/LIMIT 100$/);
    await unfinishedStories(-5);
    expect(db.statements[1]?.query).toMatch(/LIMIT 1$/);
  });
});

describe("findStory", () => {
  it("gives the page and threat a story was created for", async () => {
    db.reply = (): unknown[] => [{ page_id: "524289", threat_id: "t-1" }];
    await expect(findStory("10001")).resolves.toEqual({
      pageId: "524289",
      threatId: "t-1",
    });
    expect(db.statements[0]?.params).toEqual(["10001"]);
  });

  it("is null for an issue Rebar didn't create", async () => {
    await expect(findStory("555")).resolves.toBeNull();
  });
});

describe("countOpen", () => {
  it("counts accepted threats and those still open", async () => {
    db.reply = (): unknown[] => [{ accepted: "4", open: "3", open_high: "1" }];
    await expect(countOpen("42")).resolves.toEqual({
      accepted: 4,
      open: 3,
      openHigh: 1,
    });
    expect(db.statements[0]?.query).toMatch(
      /t.status IN \('accepted', 'edited'\)/,
    );
    expect(db.statements[0]?.query).toMatch(
      /t.severity IN \('High', 'Critical'\)/,
    );
  });

  it("is zero for a page without accepted threats", async () => {
    db.reply = (): unknown[] => [{ accepted: 0, open: null, open_high: null }];
    await expect(countOpen("42")).resolves.toEqual({
      accepted: 0,
      open: 0,
      openHigh: 0,
    });
  });
});

describe("countPage", () => {
  it("counts every threat on the page and its created stories", async () => {
    db.reply = (): unknown[] => [{ threats: "12", stories: "2" }];
    await expect(countPage("42")).resolves.toEqual({ threats: 12, stories: 2 });
    expect(db.statements[0]?.query).toMatch(/FROM threat WHERE page_id = \?/);
    expect(db.statements[0]?.query).not.toMatch(/status/);
    expect(db.statements[0]?.query).toMatch(/issue_id <> ''/);
    expect(db.statements[0]?.params).toEqual(["42", "42"]);
  });
});
