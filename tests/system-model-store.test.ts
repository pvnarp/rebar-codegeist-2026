import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SystemModel } from "../src/extract/model";
import { loadSystemModel, saveSystemModel } from "../src/store/system-model";

type Row = Record<string, unknown>;
type Table = "model_component" | "model_flow";

/**
 * A tiny in-memory database that understands only the statements the
 * system model store sends, so tests can check what ends up saved,
 * including when two passes interleave.
 */
const db = vi.hoisted(() => {
  const state = {
    job: null as { text_hash: string; prompt_version: string } | null,
    model: null as Row | null,
    parts: { model_component: [] as Row[], model_flow: [] as Row[] },
    writes: [] as string[],
    /** Called after each statement; may pause the caller. */
    after: undefined as ((query: string) => Promise<void>) | undefined,
  };

  const flat = (query: string): string => query.replace(/\s+/g, " ").trim();

  const run = (query: string, params: unknown[]): unknown => {
    const q = flat(query);
    let match: RegExpMatchArray | null;
    if (q.startsWith("SELECT text_hash, prompt_version FROM ai_job")) {
      return state.job === null ? [] : [state.job];
    }
    if (q.startsWith("SELECT text_hash, job_version, status")) {
      return state.model === null ? [] : [state.model];
    }
    if (
      (match = /^SELECT .* FROM (model_component|model_flow) WHERE/.exec(q))
    ) {
      const table = match[1] as Table;
      return state.parts[table]
        .filter(
          (row) => row.text_hash === params[1] && row.job_version === params[2],
        )
        .sort((a, b) => Number(a.position) - Number(b.position));
    }
    state.writes.push(q.split(" ").slice(0, 3).join(" "));
    if (
      (match =
        /^DELETE FROM (model_component|model_flow) WHERE page_id = \? AND text_hash = \? AND job_version = \?$/.exec(
          q,
        ))
    ) {
      const table = match[1] as Table;
      state.parts[table] = state.parts[table].filter(
        (row) => row.text_hash !== params[1] || row.job_version !== params[2],
      );
      return { affectedRows: 0 };
    }
    if (
      (match =
        /^DELETE FROM (model_component|model_flow) WHERE page_id = \? AND NOT EXISTS/.exec(
          q,
        ))
    ) {
      const table = match[1] as Table;
      const keep = [
        `${String(state.model?.text_hash)} ${String(state.model?.job_version)}`,
        `${String(state.job?.text_hash)} ${String(state.job?.prompt_version)}`,
      ];
      state.parts[table] = state.parts[table].filter((row) =>
        keep.includes(`${String(row.text_hash)} ${String(row.job_version)}`),
      );
      return { affectedRows: 0 };
    }
    if (
      (match =
        /^INSERT INTO (model_component|model_flow) \(([^)]*)\) VALUES/.exec(q))
    ) {
      const table = match[1] as Table;
      const columns = (match[2] ?? "").split(",").map((c) => c.trim());
      for (let at = 0; at < params.length; at += columns.length) {
        state.parts[table].push(
          Object.fromEntries(columns.map((c, i) => [c, params[at + i]])),
        );
      }
      return { affectedRows: params.length / columns.length };
    }
    if (q.startsWith("INSERT INTO system_model")) {
      if (
        !q.includes(
          "FROM ai_job WHERE page_id = ? AND text_hash = ? AND prompt_version = ?",
        )
      ) {
        throw new Error("The model row must be published conditionally.");
      }
      const [
        ,
        ,
        textHash,
        ,
        status,
        boundaries,
        assumptions,
        message,
        ,
        jobVersion,
      ] = params;
      const [, jobHash, jobPrompt] = params.slice(10);
      if (
        state.job?.text_hash !== jobHash ||
        state.job?.prompt_version !== jobPrompt
      ) {
        return { affectedRows: 0 };
      }
      state.model = {
        text_hash: textHash,
        job_version: jobVersion,
        status,
        boundaries,
        assumptions,
        message,
      };
      return { affectedRows: 1 };
    }
    throw new Error(`Unexpected statement: ${q}`);
  };

  return { state, run };
});

vi.mock("@forge/sql", (): object => ({
  sql: {
    prepare: (query: string): object => {
      let params: unknown[] = [];
      const prepared = {
        bindParams: (...bound: unknown[]): object => {
          params = bound;
          return prepared;
        },
        execute: async (): Promise<object> => {
          const rows = db.run(query, params);
          await db.state.after?.(query);
          return { rows };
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

const NOW = new Date("2026-12-04T12:00:00Z");
const keyA = {
  pageId: "42",
  pageVersion: 4,
  textHash: "a".repeat(64),
  promptVersion: "draft-v1",
};
const keyB = { ...keyA, pageVersion: 5, textHash: "b".repeat(64) };

const modelA: SystemModel = {
  boundaries: [{ id: "b1", name: "Public internet", source: ["s1"] }],
  components: [
    {
      id: "c1",
      name: "Customer",
      kind: "external",
      boundary: "b1",
      source: ["s1"],
    },
    {
      id: "c2",
      name: "Refunds API",
      kind: "process",
      boundary: null,
      source: ["s2"],
    },
  ],
  flows: [
    {
      id: "f1",
      from: "c1",
      to: "c2",
      data: "Refund request",
      crossesBoundary: true,
      source: ["s1"],
    },
  ],
  assumptions: [{ text: "Customers sign in first", source: ["s1"] }],
};

const modelB: SystemModel = {
  boundaries: [],
  components: [
    {
      id: "c1",
      name: "Payments API",
      kind: "process",
      boundary: null,
      source: ["s1"],
    },
    {
      id: "c2",
      name: "Ledger",
      kind: "store",
      boundary: null,
      source: ["s2"],
    },
  ],
  flows: [
    {
      id: "f1",
      from: "c1",
      to: "c2",
      data: "Payment",
      crossesBoundary: false,
      source: ["s2"],
    },
  ],
  assumptions: [],
};

const jobFor = (key: typeof keyA): void => {
  db.state.job = { text_hash: key.textHash, prompt_version: key.promptVersion };
};

const save = (key: typeof keyA, model: SystemModel): Promise<boolean> =>
  saveSystemModel(key, "extract-v1", "ready", model, null, NOW);

beforeEach(() => {
  db.state.job = null;
  db.state.model = null;
  db.state.parts = { model_component: [], model_flow: [] };
  db.state.writes = [];
  db.state.after = undefined;
});

describe("saveSystemModel", () => {
  it("saves a ready model that loads back the same", async () => {
    jobFor(keyA);
    await expect(save(keyA, modelA)).resolves.toBe(true);
    await expect(loadSystemModel("42")).resolves.toEqual({
      status: "ready",
      textHash: keyA.textHash,
      message: null,
      model: modelA,
    });
  });

  it("saves no parts for a page with too many or a failed pass", async () => {
    jobFor(keyA);
    await save(keyA, modelA);
    await saveSystemModel(keyA, "extract-v1", "too_many", modelA, "note", NOW);
    await expect(loadSystemModel("42")).resolves.toEqual({
      status: "too_many",
      textHash: keyA.textHash,
      message: "note",
      model: { components: [], flows: [], boundaries: [], assumptions: [] },
    });
  });

  it("replaces only its own text's rows on a retry", async () => {
    jobFor(keyA);
    await save(keyA, modelA);
    await save(keyA, modelA);
    expect(db.state.parts.model_component).toHaveLength(2);
    expect(db.state.parts.model_flow).toHaveLength(1);
  });

  it("removes an older text's rows once a newer model is published", async () => {
    jobFor(keyA);
    await save(keyA, modelA);
    jobFor(keyB);
    await save(keyB, modelB);
    expect(
      db.state.parts.model_component.every(
        ({ text_hash }) => text_hash === keyB.textHash,
      ),
    ).toBe(true);
    await expect(loadSystemModel("42")).resolves.toMatchObject({
      model: modelB,
    });
  });

  it.each([
    ["another text", { text_hash: "c".repeat(64), prompt_version: "draft-v1" }],
    [
      "another prompt",
      { text_hash: "a".repeat(64), prompt_version: "draft-v2" },
    ],
    ["no job", null],
  ])("writes nothing when the page has %s already", async (_, job) => {
    db.state.job = job;
    await expect(save(keyA, modelA)).resolves.toBe(false);
    expect(db.state.writes).toEqual([]);
    await expect(loadSystemModel("42")).resolves.toBeNull();
  });

  it.each([
    ["after its job check", "FROM ai_job WHERE page_id = ?"],
    ["before it publishes", "INSERT INTO model_flow"],
  ])(
    "keeps the newer model when an older pass pauses %s, B saves, then A resumes",
    async (_, pauseAt) => {
      jobFor(keyA);
      let resume = (): void => undefined;
      let paused = (): void => undefined;
      const atPause = new Promise<void>((resolve) => (paused = resolve));
      const gate = new Promise<void>((resolve) => (resume = resolve));
      let once = true;
      db.state.after = async (query: string): Promise<void> => {
        if (once && query.replace(/\s+/g, " ").includes(pauseAt)) {
          once = false;
          paused();
          await gate;
        }
      };

      const passA = save(keyA, modelA);
      await atPause;
      jobFor(keyB);
      await expect(save(keyB, modelB)).resolves.toBe(true);
      resume();

      await expect(passA).resolves.toBe(false);
      await expect(loadSystemModel("42")).resolves.toEqual({
        status: "ready",
        textHash: keyB.textHash,
        message: null,
        model: modelB,
      });
      expect(
        db.state.parts.model_component.every(
          ({ text_hash }) => text_hash === keyB.textHash,
        ),
      ).toBe(true);
    },
  );
});

describe("two section passes over the same text", () => {
  const sectionA = { ...keyA, promptVersion: "draft-v2@s1-s4" };
  const sectionB = { ...keyA, promptVersion: "draft-v2@s5-s9" };

  it("keeps section B's model whole when section A pauses, B saves, then A resumes", async () => {
    jobFor(sectionA);
    let resume = (): void => undefined;
    let paused = (): void => undefined;
    const atPause = new Promise<void>((resolve) => (paused = resolve));
    const gate = new Promise<void>((resolve) => (resume = resolve));
    let once = true;
    db.state.after = async (query: string): Promise<void> => {
      if (once && query.includes("FROM ai_job WHERE page_id = ?")) {
        once = false;
        paused();
        await gate;
      }
    };

    const passA = save(sectionA, modelA);
    await atPause;
    jobFor(sectionB);
    await expect(save(sectionB, modelB)).resolves.toBe(true);
    resume();

    await expect(passA).resolves.toBe(false);
    await expect(loadSystemModel("42")).resolves.toEqual({
      status: "ready",
      textHash: keyA.textHash,
      message: null,
      model: modelB,
    });
    for (const table of ["model_component", "model_flow"] as const) {
      expect(
        db.state.parts[table].every(
          ({ job_version }) => job_version === sectionB.promptVersion,
        ),
      ).toBe(true);
    }
  });
});

describe("loadSystemModel", () => {
  it("returns null when no model was made", async () => {
    await expect(loadSystemModel("42")).resolves.toBeNull();
  });

  it("gives the pass's version only when asked", async () => {
    const section = { ...keyA, promptVersion: "draft-v2@s1-s4" };
    jobFor(section);
    await save(section, modelA);
    const saved = await loadSystemModel("42", true);
    expect(saved?.jobVersion).toBe("draft-v2@s1-s4");
    expect(await loadSystemModel("42")).not.toHaveProperty("jobVersion");
  });

  it("reads a crossing flow stored as text", async () => {
    jobFor(keyA);
    await save(keyA, modelA);
    for (const row of db.state.parts.model_flow) {
      row.crosses_boundary = "1";
    }
    const saved = await loadSystemModel("42");
    expect(saved?.model.flows[0]?.crossesBoundary).toBe(true);
  });
});
