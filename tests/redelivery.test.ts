import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROMPT_VERSION } from "../prompts/draft-v2";
import type { Draft, SavedDraft } from "../src/api/types";
import {
  MAX_AI_CHARS,
  queueAiPass,
  runAiPass,
  textHash,
} from "../src/draft/ai-job";
import { draftWithAi } from "../src/draft/ai-pass";
import { runExtraction } from "../src/extract/job";
import { extractWithAi } from "../src/extract/ai-pass";
import type { SavedSystemModel, SystemModel } from "../src/extract/model";
import { readPageAsApp, type PageBody } from "../src/page/read-page";
import { STALE_AFTER_MS } from "../src/store/ai-jobs";
import { loadDraft, loadSentences } from "../src/store/drafts";
import { loadSystemModel } from "../src/store/system-model";
import { onPageUpdated, runSecondLook } from "../src/triggers/page-events";

/*
 * Forge delivers a queue event again when its function times out. These
 * tests run the real job stores over a small fake of the two job tables,
 * with the model calls stubbed, and count the model calls.
 */

interface Row {
  status: string;
  text_hash: string;
  key2: string;
  updated_at: string;
  message: string | null;
}

const db = vi.hoisted(() => ({
  aiJob: null as Row | null,
  drift: null as Row | null,
  runs: 0,
  writes: [] as string[],
}));

vi.mock("@forge/sql", (): object => {
  const run = (query: string, p: unknown[]): unknown => {
    const q = query.replace(/\s+/g, " ").trim();
    const job = db.aiJob;
    const drift = db.drift;
    const claim = (row: Row | null): object => {
      const hit =
        row !== null &&
        row.status === "queued" &&
        row.text_hash === p[2] &&
        row.key2 === p[3];
      if (hit) {
        row.status = "running";
        row.updated_at = String(p[0]);
      }
      return { affectedRows: hit ? 1 : 0 };
    };
    if (!q.startsWith("SELECT")) {
      db.writes.push(q.split(" ").slice(0, 3).join(" "));
    }
    if (q.startsWith("SELECT runs FROM ai_usage")) {
      return [{ runs: 0 }];
    }
    if (q.startsWith("INSERT IGNORE INTO")) {
      return { affectedRows: 0 };
    }
    if (q.startsWith("UPDATE ai_usage SET runs = runs + 1")) {
      db.runs += 1;
      return { affectedRows: 1 };
    }
    if (q.startsWith("UPDATE ai_page_usage SET runs = runs + 1")) {
      return { affectedRows: 1 };
    }
    if (q.startsWith("SELECT") && q.includes("FROM ai_job")) {
      return job === null
        ? []
        : [
            {
              page_version: 4,
              text_hash: job.text_hash,
              prompt_version: job.key2,
              status: job.status,
              threat_count: 0,
              message: job.message,
              updated_at: job.updated_at,
            },
          ];
    }
    if (q.startsWith("INSERT INTO ai_job")) {
      db.aiJob = {
        text_hash: String(p[2]),
        key2: String(p[3]),
        status: String(p[4]),
        message: p[6] as string | null,
        updated_at: String(p[8]),
      };
      return { affectedRows: 1 };
    }
    if (q.startsWith("UPDATE ai_job SET status = 'running'")) {
      return claim(job);
    }
    if (q.startsWith("UPDATE ai_job SET status = ?")) {
      if (job !== null && job.text_hash === p[5] && job.key2 === p[6]) {
        job.status = String(p[0]);
        job.message = p[2] as string | null;
        return { affectedRows: 1 };
      }
      return { affectedRows: 0 };
    }
    if (q.startsWith("SELECT") && q.includes("FROM drift")) {
      return drift === null
        ? []
        : [
            {
              page_version: 4,
              text_hash: drift.text_hash,
              base_hash: drift.key2,
              status: drift.status,
              changes: "[]",
              removed_quotes: "[]",
              model: null,
              message: drift.message,
              updated_at: drift.updated_at,
            },
          ];
    }
    if (q.startsWith("INSERT INTO drift")) {
      db.drift = {
        text_hash: String(p[2]),
        key2: String(p[3]),
        status: "queued",
        message: null,
        updated_at: String(p[4]),
      };
      return { affectedRows: 1 };
    }
    if (q.startsWith("UPDATE drift SET status = 'running'")) {
      return claim(drift);
    }
    if (q.startsWith("UPDATE drift SET status = ?")) {
      if (drift !== null && drift.text_hash === p[7] && drift.key2 === p[8]) {
        drift.status = String(p[0]);
        return { affectedRows: 1 };
      }
      return { affectedRows: 0 };
    }
    return [];
  };
  return {
    sql: {
      prepare: (query: string): object => {
        let params: unknown[] = [];
        const prepared = {
          bindParams: (...bound: unknown[]): object => {
            params = bound;
            return prepared;
          },
          execute: (): Promise<object> =>
            Promise.resolve({ rows: run(query, params) }),
        };
        return prepared;
      },
    },
    migrationRunner: {
      enqueue: (): object => ({}),
      run: (): Promise<string[]> => Promise.resolve([]),
    },
  };
});
vi.mock("@forge/events", () => ({ Queue: vi.fn() }));
vi.mock("../src/draft/ai-pass", () => ({
  draftWithAi: vi.fn(),
  draftPartsWithAi: vi.fn(),
}));
vi.mock("../src/extract/job", () => ({ runExtraction: vi.fn() }));
vi.mock("../src/extract/ai-pass", () => ({ extractWithAi: vi.fn() }));
vi.mock("../src/live/page-channel", () => ({ announce: vi.fn() }));
vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readPageAsApp: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(),
  upsertThreat: vi.fn(),
}));
vi.mock("../src/store/system-model", () => ({ loadSystemModel: vi.fn() }));

const NOW = new Date("2026-12-09T10:00:00Z");
const clock = (): Date => NOW;

const sentences = [{ sid: "s1", text: "The refunds API takes refunds." }];
const draft: Draft = {
  pageTitle: "Refunds",
  pageVersion: 4,
  sentences,
  threats: [],
  notes: [],
};
const saved: SavedDraft = {
  pageTitle: "Refunds",
  pageVersion: 4,
  notes: [],
  threats: [],
};
const aiEvent = {
  body: {
    pageId: "524289",
    pageVersion: 4,
    textHash: textHash(draft),
    promptVersion: PROMPT_VERSION,
  },
};

/** The body of the first event a fake queue was given. */
const pushedBody = (push: { mock: { calls: unknown[][] } }): unknown =>
  (push.mock.calls as [{ body: unknown }][])[0]?.[0].body;

const setJob = (status: string): void => {
  db.aiJob = {
    status,
    text_hash: textHash(draft),
    key2: PROMPT_VERSION,
    message: null,
    updated_at: "2026-12-09 09:59:00",
  };
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  db.aiJob = null;
  db.drift = null;
  db.runs = 0;
  db.writes = [];
  vi.mocked(loadDraft).mockResolvedValue(saved);
  vi.mocked(loadSentences).mockResolvedValue(sentences);
  vi.mocked(runExtraction).mockResolvedValue(null);
  vi.mocked(draftWithAi).mockResolvedValue({ threats: [], dropped: 0 });
});

describe("a redelivered AI pass event", () => {
  it("makes one model call for two deliveries of the same queued event", async () => {
    setJob("queued");
    await runAiPass(aiEvent, clock);
    await runAiPass(aiEvent, clock);
    expect(draftWithAi).toHaveBeenCalledTimes(1);
    expect(db.aiJob?.status).toBe("done");
  });

  it("makes one model call when the two deliveries arrive at once", async () => {
    setJob("queued");
    await Promise.all([runAiPass(aiEvent, clock), runAiPass(aiEvent, clock)]);
    expect(draftWithAi).toHaveBeenCalledTimes(1);
  });

  it.each(["running", "done", "failed"])(
    "makes no model call and writes nothing when the job is %s",
    async (status) => {
      setJob(status);
      await runAiPass(aiEvent, clock);
      expect(runExtraction).not.toHaveBeenCalled();
      expect(draftWithAi).not.toHaveBeenCalled();
      expect(db.writes).toEqual(["UPDATE ai_job SET"]);
      expect(db.aiJob?.status).toBe(status);
    },
  );

  it("pays nothing again after a first attempt that failed", async () => {
    setJob("queued");
    vi.mocked(draftWithAi).mockRejectedValueOnce(new Error("model down"));
    await runAiPass(aiEvent, clock);
    expect(db.aiJob?.status).toBe("failed");
    await runAiPass(aiEvent, clock);
    expect(draftWithAi).toHaveBeenCalledTimes(1);
  });

  it("lets a person re-queue a stale running pass, for a new daily run and one call", async () => {
    setJob("running");
    const later = new Date(NOW.getTime() + STALE_AFTER_MS + 1000);
    const queue = { push: vi.fn().mockResolvedValue(undefined) };
    await expect(
      queueAiPass("524289", draft, "acct-1", later, queue),
    ).resolves.toBe("queued");
    expect(db.runs).toBe(1);
    const pushed = { body: pushedBody(queue.push) };
    await runAiPass(pushed, () => later);
    await runAiPass(aiEvent, () => later);
    expect(draftWithAi).toHaveBeenCalledTimes(1);
  });
});

describe("the AI pass size limit", () => {
  const long = (chars: number): Draft => ({
    ...draft,
    sentences: [
      { sid: "s1", text: "a".repeat(chars - 10) },
      { sid: "s2", text: "b".repeat(10) },
    ],
  });

  it("drafts a page over the limit with the rule pack only, and says so", async () => {
    const queue = { push: vi.fn() };
    await expect(
      queueAiPass("524289", long(MAX_AI_CHARS + 1), "acct-1", NOW, queue),
    ).resolves.toBe("too-long");
    expect(queue.push).not.toHaveBeenCalled();
    expect(db.runs).toBe(0);
    expect(db.aiJob?.status).toBe("failed");
    expect(db.aiJob?.message).toMatch(/too long.*rule pack/);
  });

  it("queues a page at the limit", async () => {
    const queue = { push: vi.fn().mockResolvedValue(undefined) };
    await expect(
      queueAiPass("524289", long(MAX_AI_CHARS), "acct-1", NOW, queue),
    ).resolves.toBe("queued");
    expect(queue.push).toHaveBeenCalledTimes(1);
  });
});

describe("a redelivered second look event", () => {
  const reviewedModel: SystemModel = {
    components: [],
    flows: [],
    boundaries: [],
    assumptions: [],
  };
  const reviewed: SavedSystemModel = {
    status: "ready",
    textHash: textHash({ pageTitle: "Refunds", sentences }),
    message: null,
    model: reviewedModel,
  };
  const paragraph = (text: string): object => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  });
  const edited: PageBody = {
    title: "Refunds",
    version: 5,
    doc: {
      type: "doc",
      content: [
        paragraph("The refunds API takes refunds."),
        paragraph("A fraud check reviews each refund."),
      ],
    } as PageBody["doc"],
  };
  const pageEvent = {
    eventType: "avi:confluence:updated:page",
    content: { id: "524289", type: "page", version: { number: 5 } },
  };

  const queueOne = async (): Promise<{ body: unknown }> => {
    const queue = { push: vi.fn().mockResolvedValue(undefined) };
    await onPageUpdated(pageEvent, clock, queue);
    expect(db.drift?.status).toBe("queued");
    return { body: pushedBody(queue.push) };
  };

  beforeEach(() => {
    vi.mocked(loadSystemModel).mockResolvedValue(reviewed);
    vi.mocked(readPageAsApp).mockResolvedValue(edited);
    vi.mocked(extractWithAi).mockResolvedValue({
      model: reviewedModel,
      dropped: 0,
      tooMany: false,
    });
  });

  it("makes one model call for two deliveries of the same queued event", async () => {
    const event = await queueOne();
    await runSecondLook(event, clock);
    await runSecondLook(event, clock);
    expect(extractWithAi).toHaveBeenCalledTimes(1);
    expect(db.drift?.status).toBe("ready");
  });

  it("makes one model call when the two deliveries arrive at once", async () => {
    const event = await queueOne();
    await Promise.all([
      runSecondLook(event, clock),
      runSecondLook(event, clock),
    ]);
    expect(extractWithAi).toHaveBeenCalledTimes(1);
  });

  it("makes no model call and writes nothing when the look is already running", async () => {
    const event = await queueOne();
    if (db.drift !== null) {
      db.drift.status = "running";
    }
    db.writes = [];
    await runSecondLook(event, clock);
    expect(readPageAsApp).toHaveBeenCalledTimes(1);
    expect(extractWithAi).not.toHaveBeenCalled();
    expect(db.writes).toEqual(["UPDATE drift SET"]);
  });
});
