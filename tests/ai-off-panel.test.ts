import { beforeEach, describe, expect, it, vi } from "vitest";
import refunds from "../samples/refunds-service.adf.json";
import { draftThreats } from "../src/api/draft-threats";
import { loadDraft } from "../src/api/load-draft";
import type { MacroResponse, ReviewedThreat } from "../src/api/types";
import { runAiPass } from "../src/draft/ai-job";
import { chat } from "@forge/llm";
import { readAccess, readPage } from "../src/page/read-page";

/*
 * The macro's own path end to end, over a small fake of Rebar's tables:
 * the person drafts (the rule pack saves its threats and queues an AI
 * pass), the AI pass runs and the model call fails, and the macro loads
 * the page again. The rule-pack threats must still be there, and the
 * pass must say why the AI part is missing. Only the model call, the
 * queue and the Confluence reads are stubbed; the stores are real.
 */

interface ThreatRow {
  threat_id: string;
  stride: string;
  severity: string;
  source_sids: string;
  body: string;
  origin: string;
  status: string;
  dismiss_reason: null;
  reviewed_by: null;
  reviewed_at: null;
  last_seen_version: number;
}

interface JobRow {
  page_version: number;
  text_hash: string;
  prompt_version: string;
  status: string;
  threat_count: number;
  message: string | null;
  updated_at: string;
  requested_at: string;
}

const db = vi.hoisted(() => ({
  model: null as {
    page_title: string;
    page_version: number;
    notes: string;
  } | null,
  sentences: [] as { sid: string; text: string }[],
  threats: new Map<string, ThreatRow>(),
  job: null as JobRow | null,
  pushed: [] as { body: unknown }[],
}));

vi.mock("@forge/sql", async (importOriginal): Promise<object> => {
  const run = (query: string, p: unknown[]): unknown => {
    const q = query.replace(/\s+/g, " ").trim();
    const affected = (n: number): object => ({ affectedRows: n });
    if (q.startsWith("INSERT INTO model")) {
      db.model = {
        page_title: String(p[1]),
        page_version: Number(p[2]),
        notes: String(p[3]),
      };
      return affected(1);
    }
    if (
      q.startsWith(
        "SELECT page_title, page_version, notes, created_at FROM model",
      )
    ) {
      return db.model === null ? [] : [db.model];
    }
    if (q.startsWith("DELETE FROM sentence")) {
      db.sentences = [];
      return affected(0);
    }
    if (q.startsWith("INSERT INTO sentence")) {
      for (let i = 0; i < p.length; i += 4) {
        db.sentences.push({ sid: String(p[i + 2]), text: String(p[i + 3]) });
      }
      return affected(p.length / 4);
    }
    if (q.startsWith("SELECT sid, text FROM sentence")) {
      return db.sentences;
    }
    if (q.startsWith("INSERT INTO threat")) {
      const id = String(p[1]);
      const old = db.threats.get(id);
      const reviewed =
        old !== undefined &&
        ["edited", "accepted", "dismissed"].includes(old.status);
      db.threats.set(id, {
        threat_id: id,
        stride: reviewed ? old.stride : String(p[2]),
        severity: reviewed ? old.severity : String(p[3]),
        source_sids: reviewed ? old.source_sids : String(p[4]),
        body: reviewed ? old.body : String(p[5]),
        origin: old?.origin ?? String(p[6]),
        status: old?.status ?? "draft",
        dismiss_reason: null,
        reviewed_by: null,
        reviewed_at: null,
        last_seen_version: Number(p[7]),
      });
      return affected(1);
    }
    if (
      q.startsWith(
        "UPDATE threat SET last_seen_version = ? WHERE page_id = ? AND origin = 'person'",
      )
    ) {
      for (const row of db.threats.values()) {
        if (row.origin === "person") {
          row.last_seen_version = Number(p[0]);
        }
      }
      return affected(0);
    }
    if (
      q ===
      "DELETE FROM threat WHERE page_id = ? AND status = 'draft' AND last_seen_version <> ?"
    ) {
      for (const [id, row] of db.threats) {
        if (row.status === "draft" && row.last_seen_version !== Number(p[1])) {
          db.threats.delete(id);
        }
      }
      return affected(0);
    }
    if (
      q.startsWith(
        "DELETE FROM threat WHERE page_id = ? AND origin = 'ai' AND status = 'draft'",
      )
    ) {
      const keep = new Set(p.slice(1).map(String));
      for (const [id, row] of db.threats) {
        if (row.origin === "ai" && row.status === "draft" && !keep.has(id)) {
          db.threats.delete(id);
        }
      }
      return affected(0);
    }
    if (q.startsWith("SELECT threat_id,") && q.includes("FROM threat")) {
      return [...db.threats.values()];
    }
    if (q.startsWith("INSERT IGNORE INTO")) {
      return affected(0);
    }
    if (
      q.startsWith("UPDATE ai_usage SET runs") ||
      q.startsWith("UPDATE ai_page_usage SET runs")
    ) {
      return affected(1);
    }
    if (q.startsWith("SELECT runs FROM ai_usage")) {
      return [{ runs: 1 }];
    }
    if (q.startsWith("SELECT") && q.includes("FROM ai_job")) {
      return db.job === null ? [] : [db.job];
    }
    if (q.startsWith("INSERT INTO ai_job")) {
      db.job = {
        page_version: Number(p[1]),
        text_hash: String(p[2]),
        prompt_version: String(p[3]),
        status: String(p[4]),
        threat_count: Number(p[5]),
        message: p[6] as string | null,
        updated_at: String(p[8]),
        requested_at: String(p[9]),
      };
      return affected(1);
    }
    if (q.startsWith("UPDATE ai_job SET status = 'running'")) {
      const job = db.job;
      const hit =
        job?.status === "queued" &&
        job.text_hash === p[2] &&
        job.prompt_version === p[3];
      if (hit) {
        job.status = "running";
      }
      return affected(hit ? 1 : 0);
    }
    if (q.startsWith("UPDATE ai_job SET status = ?")) {
      const job = db.job;
      const hit =
        job !== null && job.text_hash === p[5] && job.prompt_version === p[6];
      if (hit) {
        job.status = String(p[0]);
        job.threat_count = Number(p[1]);
        job.message = p[2] as string | null;
      }
      return affected(hit ? 1 : 0);
    }
    // Every statement the stores send is handled above, so a new one
    // fails the test instead of passing unseen.
    throw new Error(`The fake database doesn't know: ${q}`);
  };
  return {
    ...(await importOriginal<object>()),
    sql: {
      prepare: (query: string): object => {
        let params: unknown[] = [];
        const prepared = {
          bindParams: (...bound: unknown[]): object => {
            params = bound;
            return prepared;
          },
          // A throw from the fake comes back as a rejection, as Forge's does.
          execute: (): Promise<object> =>
            Promise.resolve().then(() => ({ rows: run(query, params) })),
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
vi.mock("@forge/llm", () => ({ chat: vi.fn() }));
vi.mock("@forge/events", () => ({
  Queue: class {
    push(event: { body: unknown }): Promise<void> {
      db.pushed.push(event);
      return Promise.resolve();
    }
  },
}));
vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/read-page")>()),
  readPage: vi.fn(),
  readAccess: vi.fn(),
}));
vi.mock("../src/store/system-model", () => ({
  loadSystemModel: vi.fn().mockResolvedValue(null),
  saveSystemModel: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../src/store/drift", () => ({ loadDrift: vi.fn() }));
vi.mock("../src/store/jira", () => ({
  loadTarget: vi.fn().mockResolvedValue(null),
  loadStories: vi.fn().mockResolvedValue(new Map()),
}));

const NOW = new Date("2026-12-09T18:00:00Z");
const context = {
  accountId: "acct-1",
  extension: { content: { id: "524289", type: "page" } },
};

const AI_OFF =
  "AI drafting is off on this site, so these threats come from Rebar's built-in rules.";
const FAILED =
  "AI pass skipped: the AI draft didn't finish, so only the rule pack's threats are shown. Redraft open threats to retry.";

/** What Forge throws when it refuses the model call. */
const refused = (status: number): Error =>
  Object.assign(new Error("Request failed"), {
    name: "ForgeLlmAPIError",
    status,
  });

const threatsOf = (response: MacroResponse): ReviewedThreat[] => {
  if (!response.ok) {
    throw new Error(`The macro said: ${response.message}`);
  }
  return response.state.draft?.threats ?? [];
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  db.model = null;
  db.sentences = [];
  db.threats = new Map();
  db.job = null;
  db.pushed = [];
  vi.mocked(readAccess).mockResolvedValue({ canEdit: true });
  vi.mocked(readPage).mockResolvedValue({
    title: "Refunds service",
    version: 3,
    doc: refunds,
  });
});

describe("the macro after the model call fails", () => {
  it.each([
    [
      "Forge refuses it with 401",
      (): Promise<never> => Promise.reject(refused(401)),
      AI_OFF,
    ],
    [
      "Forge refuses it with 402",
      (): Promise<never> => Promise.reject(refused(402)),
      AI_OFF,
    ],
    [
      "Forge refuses it with 403",
      (): Promise<never> => Promise.reject(refused(403)),
      AI_OFF,
    ],
    [
      "the call throws",
      (): never => {
        throw new Error("socket hang up");
      },
      FAILED,
    ],
  ])("still shows the rule-pack threats when %s", async (_, fail, note) => {
    vi.mocked(chat).mockImplementation(fail);

    const drafted = await draftThreats(context, NOW);
    const ruleThreats = threatsOf(drafted);
    expect(ruleThreats.length).toBeGreaterThan(0);
    expect(ruleThreats.every(({ origin }) => origin === "rule")).toBe(true);
    expect(db.pushed).toHaveLength(1);

    await runAiPass(db.pushed[0] ?? {}, () => NOW);
    expect(chat).toHaveBeenCalled();

    const panel = await loadDraft(context);
    expect(threatsOf(panel)).toEqual(ruleThreats);
    expect(panel.ok && panel.state.ai).toMatchObject({
      status: "failed",
      threatCount: 0,
      message: note,
    });
  });
});
