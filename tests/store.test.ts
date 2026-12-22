import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Draft, Threat } from "../src/api/types";
import { bodyHash, loadDraft, saveDraft } from "../src/store/drafts";
import { saveAddedThreat, saveEdit, saveReview } from "../src/store/reviews";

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

const threat = (id: string, severity: Threat["severity"]): Threat => ({
  id,
  part: "Inbound callback",
  stride: "S",
  title: `Threat ${id}`,
  attackStory: ["Step"],
  likelihood: { level: "medium", why: "Because" },
  impact: { level: "high", why: "Because" },
  severity,
  source: ["s1"],
  mitigation: "Fix it",
  acceptanceCriteria: ["It is fixed"],
  origin: "rule",
});

const draft = (sentenceCount: number): Draft => ({
  pageTitle: "Design",
  pageVersion: 7,
  sentences: Array.from({ length: sentenceCount }, (_, i) => ({
    sid: `s${i + 1}`,
    text: `Sentence ${i + 1}.`,
  })),
  threats: [threat("a-rule", "High")],
  notes: ["A note"],
});

const queries = (): string[] =>
  db.statements.map(({ query }) =>
    query.trim().split(/\s+/).slice(0, 3).join(" "),
  );

/** The first statement that starts with the given text. */
const statement = (start: string): Statement | undefined =>
  db.statements.find(({ query }) => query.trimStart().startsWith(start));

beforeEach(() => {
  db.statements = [];
  db.reply = noRows;
});

describe("saveDraft", () => {
  it("upserts the model and threats and drops unreviewed old threats", async () => {
    await saveDraft("42", draft(2), "acct-1", NOW);
    expect(queries()).toEqual([
      "INSERT INTO model",
      "SELECT sid, text",
      "DELETE FROM sentence",
      "INSERT INTO sentence",
      "INSERT INTO threat",
      "UPDATE threat SET",
      "DELETE FROM threat",
    ]);
    expect(db.statements[0]?.params).toEqual([
      "42",
      "Design",
      7,
      '["A note"]',
      "acct-1",
      "2026-11-08 12:00:00",
    ]);
    expect(db.statements[4]?.query).toMatch(/ON DUPLICATE KEY UPDATE/);
    expect(db.statements[4]?.query).not.toMatch(/status = VALUES/);
    expect(db.statements[5]?.query).toMatch(/origin = 'person'/);
    expect(db.statements[5]?.params).toEqual([7, "42"]);
    expect(db.statements[6]?.query).toMatch(/status = 'draft'/);
    expect(db.statements[6]?.params).toEqual(["42", 7]);
  });

  /** The statuses whose stored value the upsert keeps, for each column. */
  const keptFor = async (): Promise<Map<string, string[]>> => {
    await saveDraft("42", draft(2), "acct-1", NOW);
    const upsert = (db.statements[4]?.query ?? "").replace(/\s+/g, " ");
    const kept = new Map<string, string[]>();
    for (const column of ["stride", "severity", "source_sids", "body"]) {
      const guard = new RegExp(
        `${column} = IF\\(status IN \\(([^)]*)\\), ${column}, VALUES\\(${column}\\)\\)`,
      ).exec(upsert);
      kept.set(column, guard?.[1]?.split(", ") ?? []);
    }
    expect(upsert).toMatch(/last_seen_version = VALUES\(last_seen_version\)/);
    return kept;
  };

  it("keeps a person's edited text when a draft finds the threat again", async () => {
    for (const statuses of (await keptFor()).values()) {
      expect(statuses).toContain("'edited'");
    }
  });

  it("keeps an accepted or dismissed threat's text when a later pass returns the same id with new text", async () => {
    for (const statuses of (await keptFor()).values()) {
      expect(statuses).toEqual(
        expect.arrayContaining(["'accepted'", "'dismissed'"]),
      );
      // A draft threat still takes the new pass's text.
      expect(statuses).not.toContain("'draft'");
    }
  });

  it("keeps the source sentence text with each threat", async () => {
    await saveDraft("42", draft(2), "acct-1", NOW);
    const body = JSON.parse(String(db.statements[4]?.params[5])) as {
      quotes: string[];
    };
    expect(body.quotes).toEqual(["Sentence 1."]);
  });

  it("writes sentences in batches of one hundred", async () => {
    await saveDraft("42", draft(150), "acct-1", NOW);
    const inserts = db.statements.filter(({ query }) =>
      query.startsWith("INSERT INTO sentence"),
    );
    expect(inserts.map(({ params }) => params.length)).toEqual([400, 200]);
    expect(inserts[1]?.params.slice(0, 4)).toEqual([
      "42",
      100,
      "s101",
      "Sentence 101.",
    ]);
  });
});

describe("loadDraft", () => {
  const row = (
    id: string,
    severity: Threat["severity"],
    lastSeen: number | string,
    status = "draft",
  ): object => ({
    threat_id: id,
    stride: "S",
    severity,
    source_sids: '["s1"]',
    body: JSON.stringify({
      ...threat(id, severity),
      id: undefined,
      quotes: [`Quote for ${id}`],
    }),
    origin: "rule",
    status,
    dismiss_reason: status === "dismissed" ? "duplicate" : null,
    reviewed_by: status === "draft" ? null : "acct-2",
    reviewed_at: status === "draft" ? null : "2026-11-08 12:30:00",
    last_seen_version: lastSeen,
  });

  it("returns null for a page with no draft", async () => {
    await expect(loadDraft("42")).resolves.toBeNull();
  });

  it("returns current threats first, most severe first, with reviews", async () => {
    db.reply = (query): unknown[] => {
      if (query.includes("FROM model")) {
        return [{ page_title: "Design", page_version: "7", notes: "[]" }];
      }
      return [
        row("old", "Critical", 6, "dismissed"),
        row("low", "Low", "7"),
        row("high", "High", 7, "accepted"),
      ];
    };
    const saved = await loadDraft("42");
    expect(saved?.pageVersion).toBe(7);
    expect(saved?.threats.map(({ id, current }) => [id, current])).toEqual([
      ["high", true],
      ["low", true],
      ["old", false],
    ]);
    expect(saved?.threats[0]?.review).toEqual({
      status: "accepted",
      dismissReason: null,
      reviewedBy: "acct-2",
      reviewedAt: "2026-11-08T12:30:00.000Z",
      reviewedZone: null,
    });
    expect(saved?.threats[2]?.review.dismissReason).toBe("duplicate");
    expect(saved?.threats[0]?.title).toBe("Threat high");
    expect(saved?.threats[2]?.quotes).toEqual(["Quote for old"]);
    expect(queries().some((query) => query.includes("sentence"))).toBe(false);
  });

  it("orders threats of the same severity by id", async () => {
    db.reply = (query): unknown[] =>
      query.includes("FROM model")
        ? [{ page_title: "Design", page_version: 7, notes: "[]" }]
        : [row("b-rule", "High", 7), row("a-rule", "High", 7)];
    const saved = await loadDraft("42");
    expect(saved?.threats.map(({ id }) => id)).toEqual(["a-rule", "b-rule"]);
  });

  it("says when the draft was saved, from the model row", async () => {
    db.reply = (query): unknown[] =>
      query.includes("FROM model")
        ? [
            {
              page_title: "Design",
              page_version: 7,
              notes: "[]",
              created_at: "2026-12-09 18:30:00",
            },
          ]
        : [];
    const saved = await loadDraft("42");
    expect(saved?.draftedAt).toBe("2026-12-09T18:30:00.000Z");
    expect(statement("SELECT page_title")?.query).toMatch(
      /created_at FROM model/,
    );
  });

  it("leaves the draft time out when the row has none", async () => {
    db.reply = (query): unknown[] =>
      query.includes("FROM model")
        ? [{ page_title: "Design", page_version: 7, notes: "[]" }]
        : [];
    const saved = await loadDraft("42");
    expect(saved).not.toHaveProperty("draftedAt");
  });

  it("gives each threat the hash a review of its stored text checks", async () => {
    const stored = row("a-rule", "High", 7);
    db.reply = (query): unknown[] =>
      query.includes("FROM model")
        ? [{ page_title: "Design", page_version: 7, notes: "[]" }]
        : [stored];
    const saved = await loadDraft("42");
    expect(saved?.threats[0]?.bodyHash).toBe(
      bodyHash(stored as Parameters<typeof bodyHash>[0]),
    );
    expect(saved?.threats[0]?.bodyHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

/** A stored threat row as a review reads it. */
const reviewRow = (status: string, mitigation = "Fix it"): object => ({
  status,
  stride: "S",
  severity: "High",
  body: JSON.stringify({ title: "Threat a-rule", mitigation }),
});

/** The hash the macro sends back for a row it loaded. */
const hashOf = (row: object): string =>
  bodyHash(row as Parameters<typeof bodyHash>[0]);

describe("saveReview", () => {
  it("says so for a threat the page doesn't have", async () => {
    await expect(
      saveReview(
        "42",
        { threatId: "x", decision: "accept", bodyHash: "0".repeat(64) },
        "acct-1",
        NOW,
      ),
    ).resolves.toBe("missing");
    expect(queries()).toEqual(["SELECT status, stride,"]);
  });

  it("records a dismissal on the threat and in the event log", async () => {
    db.reply = (query): unknown[] =>
      query.startsWith("SELECT") ? [{ status: "draft" }] : [];
    await saveReview(
      "42",
      { threatId: "a-rule", decision: "dismiss", reason: "duplicate" },
      "acct-1",
      NOW,
    );
    expect(queries()).toEqual([
      "SELECT status, stride,",
      "INSERT INTO event",
      "UPDATE threat SET",
    ]);
    expect(statement("UPDATE")?.params).toEqual([
      "dismissed",
      "duplicate",
      "acct-1",
      "2026-11-08 12:00:00",
      null,
      "42",
      "a-rule",
    ]);
    expect(statement("INSERT INTO event")?.params).toEqual([
      "42",
      "a-rule",
      "acct-1",
      "dismiss",
      "draft",
      "dismissed",
      "duplicate",
      "2026-11-08 12:00:00",
    ]);
  });

  it("clears the reviewer on reopen but logs who reopened", async () => {
    db.reply = (query): unknown[] =>
      query.startsWith("SELECT") ? [{ status: "accepted" }] : [];
    await saveReview(
      "42",
      { threatId: "a-rule", decision: "reopen" },
      "acct-1",
      NOW,
    );
    expect(statement("UPDATE")?.params.slice(0, 4)).toEqual([
      "draft",
      null,
      null,
      null,
    ]);
    expect(statement("INSERT INTO event")?.params.slice(2, 6)).toEqual([
      "acct-1",
      "reopen",
      "accepted",
      "draft",
    ]);
  });
});

describe("saveReview of an accept", () => {
  it("saves it when the stored text is the text the reviewer saw", async () => {
    const row = reviewRow("draft");
    db.reply = (query): unknown[] => (query.startsWith("SELECT") ? [row] : []);
    await expect(
      saveReview(
        "42",
        { threatId: "a-rule", decision: "accept", bodyHash: hashOf(row) },
        "acct-1",
        NOW,
      ),
    ).resolves.toBe("saved");
    expect(statement("UPDATE")?.params[0]).toBe("accepted");
  });

  it("refuses it when the stored text changed since the reviewer saw it", async () => {
    const seen = hashOf(reviewRow("draft"));
    db.reply = (query): unknown[] =>
      query.startsWith("SELECT")
        ? [reviewRow("draft", "No action needed")]
        : [];
    await expect(
      saveReview(
        "42",
        { threatId: "a-rule", decision: "accept", bodyHash: seen },
        "acct-1",
        NOW,
      ),
    ).resolves.toBe("changed");
    expect(queries()).toEqual(["SELECT status, stride,"]);
  });

  it("refuses it when only the severity changed", async () => {
    const seen = hashOf(reviewRow("draft"));
    db.reply = (query): unknown[] =>
      query.startsWith("SELECT")
        ? [{ ...reviewRow("draft"), severity: "Low" }]
        : [];
    await expect(
      saveReview(
        "42",
        { threatId: "a-rule", decision: "accept", bodyHash: seen },
        "acct-1",
        NOW,
      ),
    ).resolves.toBe("changed");
  });
});

describe("saveReview on an edited threat", () => {
  it("keeps it edited when it is accepted, so a redraft keeps its text", async () => {
    const row = reviewRow("edited");
    db.reply = (query): unknown[] => (query.startsWith("SELECT") ? [row] : []);
    await saveReview(
      "42",
      { threatId: "a-rule", decision: "accept", bodyHash: hashOf(row) },
      "acct-1",
      NOW,
    );
    expect(statement("INSERT INTO event")?.params.slice(3, 6)).toEqual([
      "accept",
      "edited",
      "edited",
    ]);
    expect(statement("UPDATE")?.params[0]).toBe("edited");
  });
});

describe("saveEdit", () => {
  const edit = {
    threatId: "a-rule",
    title: "New title",
    attackStory: ["New step"],
    mitigation: "New fix",
    acceptanceCriteria: ["New check"],
  };
  const row = (status: string, issueId: string | null = null): unknown[] => [
    {
      status,
      issue_id: issueId,
      body: JSON.stringify({
        part: "Inbound callback",
        title: "Old title",
        attackStory: ["Old step"],
        likelihood: { level: "high", why: "Because" },
        impact: { level: "high", why: "Because" },
        mitigation: "Old fix",
        acceptanceCriteria: ["Old check"],
        quotes: ["Sentence 1."],
      }),
    },
  ];

  it("logs the text before and after, then saves it as edited", async () => {
    db.reply = (query): unknown[] =>
      query.trimStart().startsWith("SELECT") ? row("accepted") : [];
    await expect(saveEdit("42", edit, "acct-1", NOW)).resolves.toBe("saved");
    expect(queries()).toEqual([
      "SELECT t.status, t.body,",
      "INSERT INTO event",
      "UPDATE threat SET",
    ]);
    const event = statement("INSERT INTO event");
    expect(event?.query).toMatch(/'edit', \?, 'edited'/);
    expect(event?.params.slice(0, 5)).toEqual([
      "42",
      "a-rule",
      "acct-1",
      "accepted",
      "2026-11-08 12:00:00",
    ]);
    expect(JSON.parse(String(event?.params[5]))).toEqual({
      title: "Old title",
      attackStory: ["Old step"],
      mitigation: "Old fix",
      acceptanceCriteria: ["Old check"],
    });
    expect(JSON.parse(String(event?.params[6]))).toEqual({
      title: "New title",
      attackStory: ["New step"],
      mitigation: "New fix",
      acceptanceCriteria: ["New check"],
    });
    const update = statement("UPDATE");
    expect(update?.query).toMatch(/status = 'edited'/);
    const body = JSON.parse(String(update?.params[0])) as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({
      title: "New title",
      part: "Inbound callback",
      quotes: ["Sentence 1."],
    });
    expect(update?.params.slice(1)).toEqual([
      "acct-1",
      "2026-11-08 12:00:00",
      null,
      "42",
      "a-rule",
    ]);
  });

  it.each([
    [[], "missing"],
    [row("dismissed"), "dismissed"],
    [row("accepted", "10001"), "has_story"],
  ])("changes nothing when the threat is %j", async (rows, result) => {
    db.reply = (): unknown[] => rows;
    await expect(saveEdit("42", edit, "acct-1", NOW)).resolves.toBe(result);
    expect(queries()).toEqual(["SELECT t.status, t.body,"]);
  });
});

describe("saveAddedThreat", () => {
  it("logs the threat, then saves it accepted with origin person", async () => {
    await saveAddedThreat(
      "42",
      { ...threat("person-0123456789ab", "High"), origin: "person" },
      ["Sentence 1."],
      7,
      "acct-1",
      NOW,
    );
    expect(queries()).toEqual(["INSERT INTO event", "INSERT INTO threat"]);
    expect(statement("INSERT INTO event")?.query).toMatch(
      /'add', 'none', 'accepted'/,
    );
    const insert = statement("INSERT INTO threat");
    expect(insert?.query).toMatch(/'person', 'accepted'/);
    expect(insert?.params[0]).toBe("42");
    expect(insert?.params[1]).toBe("person-0123456789ab");
    expect(insert?.params.slice(6)).toEqual([
      "acct-1",
      "2026-11-08 12:00:00",
      null,
      7,
    ]);
    const body = JSON.parse(String(insert?.params[5])) as {
      quotes: string[];
    };
    expect(body.quotes).toEqual(["Sentence 1."]);
  });
});

describe("the reviewer's zone", () => {
  it("is saved with an accept", async () => {
    const row = reviewRow("draft");
    db.reply = (query): unknown[] => (query.startsWith("SELECT") ? [row] : []);
    await saveReview(
      "42",
      {
        threatId: "a-rule",
        decision: "accept",
        bodyHash: hashOf(row),
        timeZone: "America/Chicago",
      },
      "acct-1",
      NOW,
    );
    expect(statement("UPDATE")?.query).toContain("reviewed_zone = ?");
    expect(statement("UPDATE")?.params).toEqual([
      "accepted",
      null,
      "acct-1",
      "2026-11-08 12:00:00",
      "America/Chicago",
      "42",
      "a-rule",
    ]);
  });

  it("is saved as none when the accept sent none", async () => {
    const row = reviewRow("draft");
    db.reply = (query): unknown[] => (query.startsWith("SELECT") ? [row] : []);
    await saveReview(
      "42",
      { threatId: "a-rule", decision: "accept", bodyHash: hashOf(row) },
      "acct-1",
      NOW,
    );
    expect(statement("UPDATE")?.params[4]).toBeNull();
  });

  it("is cleared on reopen, with the accept time", async () => {
    db.reply = (query): unknown[] =>
      query.startsWith("SELECT") ? [{ status: "accepted" }] : [];
    await saveReview(
      "42",
      { threatId: "a-rule", decision: "reopen", timeZone: "Asia/Tokyo" },
      "acct-1",
      NOW,
    );
    expect(statement("UPDATE")?.params.slice(2, 5)).toEqual([null, null, null]);
  });

  it("is saved with an edit and an added threat", async () => {
    db.reply = (query): unknown[] =>
      query.startsWith("SELECT")
        ? [{ status: "accepted", issue_id: null, body: "{}" }]
        : [];
    await saveEdit(
      "42",
      {
        threatId: "a-rule",
        title: "T",
        attackStory: ["S"],
        mitigation: "M",
        acceptanceCriteria: ["C"],
        timeZone: "Asia/Tokyo",
      },
      "acct-1",
      NOW,
    );
    expect(statement("UPDATE")?.params.slice(1, 4)).toEqual([
      "acct-1",
      "2026-11-08 12:00:00",
      "Asia/Tokyo",
    ]);
    db.statements = [];
    await saveAddedThreat(
      "42",
      { ...threat("person-0123456789ab", "High"), origin: "person" },
      ["Sentence 1."],
      7,
      "acct-1",
      NOW,
      "Asia/Tokyo",
    );
    expect(statement("INSERT INTO threat")?.params.slice(6)).toEqual([
      "acct-1",
      "2026-11-08 12:00:00",
      "Asia/Tokyo",
      7,
    ]);
  });

  it("is read back with the review, and null on a row saved before it", async () => {
    const stored = {
      threat_id: "a-rule",
      stride: "S",
      severity: "High",
      source_sids: '["s1"]',
      body: JSON.stringify({
        ...threat("a-rule", "High"),
        id: undefined,
        quotes: [],
      }),
      origin: "rule",
      status: "accepted",
      dismiss_reason: null,
      reviewed_by: "acct-2",
      reviewed_at: "2026-11-08 12:30:00",
      last_seen_version: 7,
    };
    db.reply = (query): unknown[] =>
      query.includes("FROM model")
        ? [{ page_title: "Design", page_version: 7, notes: "[]" }]
        : [
            stored,
            { ...stored, threat_id: "b-rule", reviewed_zone: "Asia/Tokyo" },
          ];
    const saved = await loadDraft("42");
    expect(statement("SELECT threat_id")?.query).toContain("reviewed_zone");
    expect(
      saved?.threats.map(({ id, review }) => [id, review.reviewedZone]),
    ).toEqual([
      ["a-rule", null],
      ["b-rule", "Asia/Tokyo"],
    ]);
  });
});
