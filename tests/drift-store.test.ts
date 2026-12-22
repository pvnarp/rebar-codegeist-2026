import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DAILY_CAP,
  PAGE_DAILY_CAP,
  STALE_AFTER_MS,
} from "../src/store/ai-jobs";
import {
  changedSinceReview,
  claimDrift,
  deletePageData,
  finishDrift,
  startDrift,
} from "../src/store/drift";

interface Statement {
  query: string;
  params: unknown[];
}

type Reply = (query: string) => unknown;

const db = vi.hoisted(() => ({
  statements: [] as Statement[],
  reply: undefined as ((query: string) => unknown) | undefined,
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
          return Promise.resolve({ rows: db.reply?.(query) ?? [] });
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

const NOW = new Date("2026-12-05T10:00:00Z");
const key = {
  pageId: "42",
  pageVersion: 5,
  textHash: "a".repeat(64),
  baseHash: "b".repeat(64),
};
const row = (overrides: Record<string, unknown> = {}): object => ({
  page_version: 5,
  text_hash: key.textHash,
  base_hash: key.baseHash,
  status: "ready",
  changes: "[]",
  removed_quotes: "[]",
  model: null,
  message: null,
  updated_at: "2026-12-05 09:59:00",
  ...overrides,
});
/**
 * Replies with the drift row and the day's runs. The page's runs are
 * below its cap and outside its cooldown unless `pageTaken` is false.
 */
const replies =
  (drift: object | null, runs = 0, pageTaken = true, pageRuns = 1): Reply =>
  (query) =>
    query.includes("FROM drift")
      ? drift === null
        ? []
        : [drift]
      : query.startsWith("UPDATE ai_usage")
        ? { affectedRows: runs < DAILY_CAP ? 1 : 0 }
        : query.trim().startsWith("UPDATE ai_page_usage")
          ? { affectedRows: pageTaken ? 1 : 0 }
          : query.includes("FROM ai_page_usage")
            ? [{ runs: pageRuns }]
            : [];
const wrote = (text: string): boolean =>
  db.statements.some(({ query }) => query.includes(text));

beforeEach(() => {
  db.statements = [];
  db.reply = undefined;
});

describe("startDrift", () => {
  it("takes a run from the daily cap and marks the look queued", async () => {
    db.reply = replies(null);
    await expect(startDrift(key, NOW)).resolves.toBe("started");
    expect(wrote("UPDATE ai_usage")).toBe(true);
    const insert = db.statements.find(({ query }) =>
      query.includes("INSERT INTO drift"),
    );
    expect(insert?.query).toContain("'queued'");
    expect(insert?.query).not.toContain("'running'");
  });

  it("waits for a look that is still queued", async () => {
    db.reply = replies(row({ status: "queued" }));
    await expect(startDrift(key, NOW)).resolves.toBe("busy");
    expect(wrote("UPDATE ai_usage")).toBe(false);
  });

  it("reuses a look at the same edit against the same model", async () => {
    db.reply = replies(row());
    await expect(startDrift(key, NOW)).resolves.toBe("cached");
    expect(wrote("UPDATE ai_usage")).toBe(false);
  });

  it("waits for a look that is still running", async () => {
    db.reply = replies(row({ status: "running" }));
    await expect(startDrift(key, NOW)).resolves.toBe("busy");
  });

  it("starts again once a running look is stale", async () => {
    const old = new Date(NOW.getTime() - STALE_AFTER_MS - 1000);
    db.reply = replies(
      row({
        status: "running",
        updated_at: old.toISOString().slice(0, 19).replace("T", " "),
      }),
    );
    await expect(startDrift(key, NOW)).resolves.toBe("started");
  });

  it("starts nothing once today's cap is used", async () => {
    db.reply = replies(null, DAILY_CAP);
    await expect(startDrift(key, NOW)).resolves.toBe("capped");
    expect(wrote("INSERT INTO drift")).toBe(false);
  });

  it("skips an edit inside the page's quiet window and takes no run", async () => {
    db.reply = replies(null, 0, false);
    await expect(startDrift(key, NOW)).resolves.toBe("cooldown");
    expect(wrote("UPDATE ai_usage")).toBe(false);
    expect(wrote("INSERT INTO drift")).toBe(false);
  });

  it("skips an edit once the page has used its runs for the day", async () => {
    db.reply = replies(null, 0, false, PAGE_DAILY_CAP);
    await expect(startDrift(key, NOW)).resolves.toBe("page-capped");
    expect(wrote("UPDATE ai_usage")).toBe(false);
  });
});

describe("claimDrift", () => {
  it("moves only a queued look for this edit to running, in one update", async () => {
    db.reply = (): object => ({ affectedRows: 1 });
    await expect(claimDrift(key, NOW)).resolves.toBe(true);
    expect(db.statements).toHaveLength(1);
    const claim = db.statements[0];
    expect(claim?.query).toMatch(
      /SET status = 'running'.*WHERE page_id = \? AND text_hash = \? AND base_hash = \?\s+AND status = 'queued'/s,
    );
    expect(claim?.params).toEqual([
      "2026-12-05 10:00:00",
      key.pageId,
      key.textHash,
      key.baseHash,
    ]);
  });

  it("refuses when no queued look matched", async () => {
    db.reply = (): object => ({ affectedRows: 0 });
    await expect(claimDrift(key, NOW)).resolves.toBe(false);
  });
});

describe("finishDrift", () => {
  it("lands only on the look it started", async () => {
    db.reply = (): object => ({ affectedRows: 0 });
    await expect(finishDrift(key, { message: "no" }, NOW)).resolves.toBe(false);
    const update = db.statements.at(-1);
    expect(update?.query).toContain("WHERE page_id = ? AND text_hash = ?");
    expect(update?.params.slice(-3)).toEqual([
      key.pageId,
      key.textHash,
      key.baseHash,
    ]);
  });
});

describe("changedSinceReview", () => {
  it("is true only for a ready look against the published model", async () => {
    db.reply = (): unknown[] => [{ found: 1 }];
    await expect(changedSinceReview("42")).resolves.toBe(true);
    expect(db.statements[0]?.query).toContain("m.text_hash = d.base_hash");
    db.reply = (): unknown[] => [];
    await expect(changedSinceReview("42")).resolves.toBe(false);
  });
});

describe("deletePageData", () => {
  it("deletes the page's rows from every page table", async () => {
    await deletePageData("42");
    const tables = db.statements.map(
      ({ query }) => /DELETE FROM (\w+) WHERE page_id = \?/.exec(query)?.[1],
    );
    expect(tables).toEqual(
      expect.arrayContaining(["model", "sentence", "threat", "drift"]),
    );
    expect(db.statements.every(({ params }) => params[0] === "42")).toBe(true);
  });
});
