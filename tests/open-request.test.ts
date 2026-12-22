import { beforeEach, describe, expect, it, vi } from "vitest";
import { openFromStory, openedThreat } from "../src/api/open-request";
import { PageReadError, readAccess, readLocation } from "../src/page/read-page";
import {
  OPEN_REQUEST_MS,
  saveOpenRequest,
  takeOpenRequest,
} from "../src/store/open-request";
import { findStory } from "../src/store/story-source";

interface Statement {
  query: string;
  params: unknown[];
}

const db = vi.hoisted(() => ({
  statements: [] as Statement[],
  rows: [] as unknown[],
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
          return Promise.resolve({
            rows: query.trim().startsWith("SELECT") ? db.rows : [],
          });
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
vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/read-page")>()),
  readAccess: vi.fn(),
  readLocation: vi.fn(),
}));
vi.mock("../src/store/story-source", () => ({ findStory: vi.fn() }));

const NOW = new Date("2026-12-09T20:00:00Z");

beforeEach(() => {
  db.statements = [];
  db.rows = [];
  vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
  vi.mocked(readLocation).mockResolvedValue({ title: "Refunds", url: "u" });
  vi.mocked(findStory).mockResolvedValue({
    pageId: "524289",
    threatId: "ai-3",
  });
});

describe("the open request store", () => {
  it("keeps one request per person and page, dropping stale ones", async () => {
    await saveOpenRequest("acct-1", "524289", "ai-3", NOW);
    expect(db.statements[0]?.query).toMatch(
      /^DELETE FROM open_request WHERE created_at < \?$/,
    );
    expect(db.statements[0]?.params).toEqual(["2026-12-09 19:50:00"]);
    expect(db.statements[1]?.query).toMatch(/ON DUPLICATE KEY UPDATE/);
    expect(db.statements[1]?.params).toEqual([
      "acct-1",
      "524289",
      "ai-3",
      "2026-12-09 20:00:00",
    ]);
  });

  it("takes a fresh request once, deleting it", async () => {
    db.rows = [{ threat_id: "ai-3" }];
    await expect(takeOpenRequest("acct-1", "524289", NOW)).resolves.toBe(
      "ai-3",
    );
    const [select, remove] = db.statements;
    expect(select?.params).toEqual(["acct-1", "524289", "2026-12-09 19:50:00"]);
    expect(OPEN_REQUEST_MS).toBe(10 * 60 * 1000);
    expect(remove?.query).toMatch(/^DELETE FROM open_request/);
    expect(remove?.params).toEqual(["acct-1", "524289"]);
  });

  it("gives null when none is waiting", async () => {
    await expect(takeOpenRequest("acct-1", "524289", NOW)).resolves.toBe(null);
  });
});

describe("openFromStory", () => {
  const context = { accountId: "acct-1", extension: { issue: { id: "1001" } } };

  it("keeps the story's own page and threat for the person", async () => {
    await expect(openFromStory(context, NOW)).resolves.toEqual({ ok: true });
    expect(findStory).toHaveBeenCalledWith("1001");
    expect(db.statements[1]?.params.slice(0, 3)).toEqual([
      "acct-1",
      "524289",
      "ai-3",
    ]);
  });

  it("keeps nothing for an issue Rebar didn't create", async () => {
    vi.mocked(findStory).mockResolvedValue(null);
    const response = await openFromStory(context, NOW);
    expect(response.ok).toBe(false);
    expect(db.statements).toHaveLength(0);
  });

  it("keeps nothing when the person can't read the page", async () => {
    vi.mocked(readLocation).mockRejectedValue(
      new PageReadError("You can't read it.", 403),
    );
    const response = await openFromStory(context, NOW);
    expect(response.ok).toBe(false);
    expect(db.statements).toHaveLength(0);
  });

  it("needs a signed-in person and an issue id", async () => {
    expect((await openFromStory({ extension: context.extension })).ok).toBe(
      false,
    );
    expect(
      (await openFromStory({ accountId: "acct-1", extension: {} })).ok,
    ).toBe(false);
  });
});

describe("openedThreat", () => {
  it("takes the request for this person and the macro's page", async () => {
    db.rows = [{ threat_id: "ai-3" }];
    await expect(
      openedThreat(
        { accountId: "acct-1", extension: { content: { id: "524289" } } },
        NOW,
      ),
    ).resolves.toEqual({ ok: true, threatId: "ai-3" });
    expect(db.statements[0]?.params.slice(0, 2)).toEqual(["acct-1", "524289"]);
  });
});
