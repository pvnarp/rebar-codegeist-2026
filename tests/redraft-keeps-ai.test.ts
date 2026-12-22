import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Draft, Sentence, Threat, ThreatStatus } from "../src/api/types";
import { textHash } from "../src/draft/text-hash";
import { finishAiPass, requestAiPass, type JobKey } from "../src/store/ai-jobs";
import { saveDraft } from "../src/store/drafts";

/**
 * A small in-memory stand-in for the sentence, threat and ai_job tables,
 * so these tests check the rows a redraft leaves, not the SQL it sends.
 * It understands only the statements a draft and an AI pass send, and
 * throws on any other, so a new statement can't slip past unread.
 */
interface Row {
  threat_id: string;
  body: string;
  origin: Threat["origin"];
  status: ThreatStatus;
  last_seen_version: number;
}

const db = vi.hoisted(() => ({
  sentences: [] as { sid: string; text: string }[],
  threats: [] as Row[],
  job: undefined as
    | {
        page_version: number;
        text_hash: string;
        prompt_version: string;
        status: string;
      }
    | undefined,
}));

const REVIEWED = new Set(["edited", "accepted", "dismissed"]);

/** Applies the WHERE clauses after `page_id = ?` to the threat rows. */
function matcher(where: string, params: unknown[]): (row: Row) => boolean {
  const tests: ((row: Row) => boolean)[] = [];
  let next = 0;
  for (const clause of where.split(" AND ").filter((c) => c !== "")) {
    const origin = /^origin = '(\w+)'$/.exec(clause);
    const status = /^status = '(\w+)'$/.exec(clause);
    if (origin !== null) {
      tests.push((row) => row.origin === origin[1]);
    } else if (status !== null) {
      tests.push((row) => row.status === status[1]);
    } else if (clause === "last_seen_version <> ?") {
      const version = Number(params[next++]);
      tests.push((row) => row.last_seen_version !== version);
    } else if (/^threat_id NOT IN \([?, ]+\)$/.test(clause)) {
      const keep = new Set(params.slice(next));
      next = params.length;
      tests.push((row) => !keep.has(row.threat_id));
    } else {
      throw new Error(`The fake doesn't know the clause: ${clause}`);
    }
  }
  return (row) => tests.every((test) => test(row));
}

function run(query: string, params: unknown[]): unknown {
  const q = query.replace(/\s+/g, " ").trim();
  if (q.startsWith("INSERT INTO model ")) {
    return [];
  }
  if (q.startsWith("SELECT sid, text FROM sentence WHERE page_id = ?")) {
    return db.sentences.map((s) => ({ ...s }));
  }
  if (q === "DELETE FROM sentence WHERE page_id = ?") {
    db.sentences = [];
    return [];
  }
  if (q.startsWith("INSERT INTO sentence ")) {
    for (let i = 0; i < params.length; i += 4) {
      db.sentences.push({
        sid: String(params[i + 2]),
        text: String(params[i + 3]),
      });
    }
    return [];
  }
  if (q.startsWith("INSERT INTO threat ")) {
    const [, id, , , , body, origin, version] = params;
    const row = db.threats.find(({ threat_id }) => threat_id === id);
    if (row === undefined) {
      db.threats.push({
        threat_id: String(id),
        body: String(body),
        origin: origin as Threat["origin"],
        status: "draft",
        last_seen_version: Number(version),
      });
    } else {
      if (!REVIEWED.has(row.status)) {
        row.body = String(body);
      }
      row.last_seen_version = Number(version);
    }
    return [];
  }
  const update =
    /^UPDATE threat SET last_seen_version = \? WHERE page_id = \?(?: AND )?(.*)$/.exec(
      q,
    );
  if (update !== null) {
    const [version, , ...rest] = params;
    const match = matcher(update[1] ?? "", rest);
    for (const row of db.threats.filter(match)) {
      row.last_seen_version = Number(version);
    }
    return [];
  }
  const remove = /^DELETE FROM threat WHERE page_id = \?(?: AND )?(.*)$/.exec(
    q,
  );
  if (remove !== null) {
    const match = matcher(remove[1] ?? "", params.slice(1));
    db.threats = db.threats.filter((row) => !match(row));
    return [];
  }
  if (q.startsWith("SELECT page_version, text_hash, prompt_version, status")) {
    return db.job === undefined ? [] : [{ ...db.job }];
  }
  if (q.startsWith("UPDATE ai_job SET status = ?")) {
    if (db.job !== undefined) {
      db.job.status = String(params[0]);
    }
    return [];
  }
  if (q.startsWith("INSERT INTO ai_job ")) {
    const [, version, hash, prompt, status] = params;
    db.job = {
      page_version: Number(version),
      text_hash: String(hash),
      prompt_version: String(prompt),
      status: String(status),
    };
    return [];
  }
  // The AI run counters: every run is allowed here.
  if (/^INSERT IGNORE INTO ai_(page_)?usage /.test(q)) {
    return [];
  }
  if (/^UPDATE ai_(page_)?usage SET runs = runs \+ 1/.test(q)) {
    return { affectedRows: 1 };
  }
  throw new Error(`The fake doesn't know the statement: ${q}`);
}

vi.mock("@forge/sql", (): object => ({
  sql: {
    prepare: (query: string): object => {
      let bound: unknown[] = [];
      const prepared = {
        bindParams: (...params: unknown[]): object => {
          bound = params;
          return prepared;
        },
        execute: (): Promise<object> =>
          Promise.resolve({ rows: run(query, bound) }),
      };
      return prepared;
    },
  },
  migrationRunner: {
    enqueue: (): object => ({}),
    run: (): Promise<string[]> => Promise.resolve([]),
  },
}));

const NOW = new Date("2026-12-10T12:00:00Z");
const PROMPT = "v1";

const sentences: Sentence[] = [
  { sid: "s1", text: "The API takes refunds from the web app." },
  { sid: "s2", text: "Refunds are stored in the orders database." },
];

const threat = (
  id: string,
  origin: Threat["origin"],
  title = `Threat ${id}`,
): Threat => ({
  id,
  part: "Refunds API",
  stride: "T",
  title,
  attackStory: ["Step"],
  likelihood: { level: "medium", why: "Because" },
  impact: { level: "high", why: "Because" },
  severity: "High",
  source: ["s1"],
  mitigation: "Fix it",
  acceptanceCriteria: ["It is fixed"],
  origin,
});

const draft = (
  pageVersion: number,
  text: readonly Sentence[] = sentences,
  pageTitle = "Refunds",
): Draft => ({
  pageTitle,
  pageVersion,
  sentences: [...text],
  threats: [threat("rule-1", "rule")],
  notes: [],
});

const keyOf = (d: Draft): JobKey => ({
  pageId: "42",
  pageVersion: d.pageVersion,
  textHash: textHash(d),
  promptVersion: PROMPT,
});

/** Saves a draft, then runs an AI pass over it that finds `found`. */
async function draftWithAi(d: Draft, found: readonly Threat[]): Promise<void> {
  await saveDraft("42", d, "acct-1", NOW);
  const key = keyOf(d);
  db.job = {
    page_version: key.pageVersion,
    text_hash: key.textHash,
    prompt_version: PROMPT,
    status: "running",
  };
  expect(await finishAiPass(key, found, d.sentences, NOW)).toBe(true);
}

/** A redraft through the same steps as the macro's button. */
async function redraft(d: Draft): Promise<string> {
  await saveDraft("42", d, "acct-1", NOW);
  return requestAiPass(keyOf(d), "acct-1", NOW);
}

const row = (id: string): Row | undefined =>
  db.threats.find(({ threat_id }) => threat_id === id);

const ids = (): string[] => db.threats.map(({ threat_id }) => threat_id).sort();

beforeEach(() => {
  db.sentences = [];
  db.threats = [];
  db.job = undefined;
});

describe("a redraft after a formatting-only edit", () => {
  it("keeps the AI threats nobody has reviewed, as current", async () => {
    await draftWithAi(draft(7), [threat("ai-1", "ai"), threat("ai-2", "ai")]);
    // Same title and text, new version: the AI pass is cached, not rerun.
    expect(await redraft(draft(8))).toBe("cached");
    expect(ids()).toEqual(["ai-1", "ai-2", "rule-1"]);
    expect(row("ai-1")).toMatchObject({
      status: "draft",
      last_seen_version: 8,
    });
    expect(row("ai-2")?.last_seen_version).toBe(8);
  });

  it("leaves reviewed and person-added threats as before", async () => {
    await draftWithAi(draft(7), [
      threat("ai-acc", "ai"),
      threat("ai-dis", "ai"),
      threat("ai-edit", "ai"),
    ]);
    const reviewed: [string, ThreatStatus][] = [
      ["ai-acc", "accepted"],
      ["ai-dis", "dismissed"],
      ["ai-edit", "edited"],
    ];
    for (const [id, status] of reviewed) {
      const found = row(id);
      if (found !== undefined) {
        found.status = status;
        found.body = `reviewed ${id}`;
      }
    }
    db.threats.push({
      threat_id: "person-0123456789ab",
      body: "added",
      origin: "person",
      status: "accepted",
      last_seen_version: 7,
    });
    const before = structuredClone(db.threats);

    await redraft(draft(8));

    // As before this fix: a redraft that doesn't find a reviewed AI
    // threat again leaves it, text and all, at its old version.
    for (const [id] of reviewed) {
      expect(row(id)).toEqual(before.find((r) => r.threat_id === id));
    }
    expect(row("person-0123456789ab")).toMatchObject({
      status: "accepted",
      body: "added",
      last_seen_version: 8,
    });
  });
});

describe("a redraft after the text changed", () => {
  const edited: Sentence[] = [
    ...sentences.slice(0, 1),
    { sid: "s2", text: "Refunds are now stored in a ledger service." },
  ];

  it("still drops the old unreviewed AI threats, and the new pass replaces them", async () => {
    await draftWithAi(draft(7), [threat("ai-1", "ai"), threat("ai-2", "ai")]);
    expect(await redraft(draft(8, edited))).toBe("queued");
    expect(ids()).toEqual(["rule-1"]);

    const key = keyOf(draft(8, edited));
    expect(await finishAiPass(key, [threat("ai-3", "ai")], edited, NOW)).toBe(
      true,
    );
    expect(ids()).toEqual(["ai-3", "rule-1"]);
    expect(row("ai-3")?.last_seen_version).toBe(8);
  });
});

describe("a redraft whose new AI pass finds the same threat", () => {
  it("replaces it in place, with no second copy", async () => {
    await draftWithAi(draft(7), [threat("ai-1", "ai"), threat("ai-2", "ai")]);
    // Same text, new title: the text is kept, but the pass runs again.
    const retitled = draft(8, sentences, "Refunds v2");
    expect(await redraft(retitled)).toBe("queued");
    expect(
      await finishAiPass(
        keyOf(retitled),
        [threat("ai-1", "ai", "Sharper title"), threat("ai-3", "ai")],
        sentences,
        NOW,
      ),
    ).toBe(true);

    expect(ids()).toEqual(["ai-1", "ai-3", "rule-1"]);
    expect(
      db.threats.filter(({ threat_id }) => threat_id === "ai-1"),
    ).toHaveLength(1);
    expect(JSON.parse(row("ai-1")?.body ?? "{}")).toMatchObject({
      title: "Sharper title",
    });
    expect(row("ai-1")?.last_seen_version).toBe(8);
  });
});
