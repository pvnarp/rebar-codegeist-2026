import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import { previewOf } from "../src/api/redraft-preview";
import { MAX_AI_CHARS } from "../src/draft/ai-job";
import { passVersion } from "../src/draft/pass-version";
import { textHash } from "../src/draft/text-hash";
import {
  confirmButtonLabel,
  confirmText,
  REDRAFT_LABEL,
  redraftCounts,
} from "../static/map/src/redraft";

// previewOf is pure; the modules around it need the Forge runtime.
vi.mock("@forge/events", () => ({ Queue: vi.fn() }));
vi.mock("@forge/sql", () => ({
  sql: {},
  migrationRunner: { enqueue: vi.fn(), run: vi.fn() },
}));
vi.mock("@forge/api", () => ({ default: {}, route: vi.fn() }));
vi.mock("@forge/llm", () => ({ chat: vi.fn() }));

type Counted = Pick<ReviewedThreat, "review" | "origin" | "story">;

const review = (
  status: ReviewedThreat["review"]["status"],
): ReviewedThreat["review"] => ({
  status,
  dismissReason: null,
  reviewedBy: null,
  reviewedAt: null,
});

const story = {
  id: "10001",
  key: "RD-1",
  status: "new" as const,
  statusName: "To Do",
};

/** 3 accepted (2 with stories), 1 dismissed, 1 edited, 1 added, 5 open. */
const threats: Counted[] = [
  { review: review("accepted"), origin: "rule", story },
  { review: review("accepted"), origin: "ai", story },
  { review: review("accepted"), origin: "ai", story: null },
  { review: review("dismissed"), origin: "ai", story: null },
  { review: review("edited"), origin: "rule", story: null },
  { review: review("accepted"), origin: "person", story: null },
  ...Array.from({ length: 4 }, (): Counted => ({
    review: review("draft"),
    origin: "ai",
    story: null,
  })),
  { review: review("draft"), origin: "rule", story: null },
];

describe("the redraft button", () => {
  it("says it redrafts only the open threats", () => {
    expect(REDRAFT_LABEL).toBe("Redraft open threats");
  });
});

describe("the confirm's go button", () => {
  it("says Redraft when the redraft will run", () => {
    expect(confirmButtonLabel({ ai: "runs", runsLeft: 4 })).toBe("Redraft");
    expect(confirmButtonLabel({ ai: "unchanged", runsLeft: 4 })).toBe(
      "Redraft",
    );
    expect(confirmButtonLabel(null)).toBe("Redraft");
  });

  it("says Check the page when the page fails the design check", () => {
    expect(confirmButtonLabel({ ai: "not-design", runsLeft: 4 })).toBe(
      "Check the page",
    );
  });
});

describe("redraftCounts", () => {
  it("keeps every reviewed or added threat and redrafts the rest", () => {
    expect(redraftCounts(threats)).toEqual({ kept: 6, stories: 2, open: 5 });
  });

  it("keeps a threat a person added even before it is reviewed", () => {
    expect(
      redraftCounts([
        { review: review("draft"), origin: "person", story: null },
      ]),
    ).toEqual({ kept: 1, stories: 0, open: 0 });
  });
});

describe("confirmText", () => {
  it("names what is kept, what is redrafted and the AI run it uses", () => {
    expect(confirmText(threats, true, { ai: "runs", runsLeft: 4 })).toBe(
      "Keeps 6 reviewed threats and 2 stories. Redrafts 5 open threats and the map. Uses 1 of 4 AI runs left today.",
    );
  });

  it("says no AI run is used when the page text is unchanged", () => {
    expect(confirmText(threats, true, { ai: "unchanged", runsLeft: 4 })).toBe(
      "Keeps 6 reviewed threats and 2 stories. Redrafts 5 open threats. Page text unchanged, so no AI run: 4 left today.",
    );
  });

  it("says rules only while the 2-minute gap runs", () => {
    expect(
      confirmText(threats, true, { ai: "wait", runsLeft: 3, waitMs: 61_000 }),
    ).toBe(
      "Keeps 6 reviewed threats and 2 stories. Redrafts 5 open threats and the map. Rule pack only: next AI run in 2 min, 3 left today.",
    );
  });

  it("says rules only when the daily caps are used", () => {
    expect(confirmText(threats, false, { ai: "none-left", runsLeft: 0 })).toBe(
      "Keeps 6 reviewed threats and 2 stories. Redrafts 5 open threats. Rule pack only: 0 AI runs left today.",
    );
  });

  it("says rules only for a page too long or empty for AI", () => {
    expect(confirmText(threats, false, { ai: "no-ai", runsLeft: 5 })).toBe(
      "Keeps 6 reviewed threats and 2 stories. Redrafts 5 open threats. Rule pack only: page empty or too long for AI.",
    );
  });

  it("uses one and leaves out stories when there are none", () => {
    const one: Counted[] = [
      { review: review("accepted"), origin: "rule", story: null },
      { review: review("draft"), origin: "rule", story: null },
    ];
    expect(confirmText(one, false, { ai: "runs", runsLeft: 1 })).toBe(
      "Keeps 1 reviewed threat. Redrafts 1 open threat. Uses 1 of 1 AI run left today.",
    );
  });

  it("says so when the AI check failed", () => {
    expect(confirmText(threats, true, null)).toBe(
      "Keeps 6 reviewed threats and 2 stories. Redrafts 5 open threats and the map. Couldn't check AI runs left today.",
    );
  });
});

describe("previewOf", () => {
  const page = {
    pageTitle: "Refunds",
    sentences: [{ sid: "s1", text: "The API takes refunds." }],
  };
  const done = { textHash: textHash(page), promptVersion: passVersion(null) };

  it("reuses a done pass of the same text, taking no run", () => {
    expect(previewOf(page, done, 4, 0)).toEqual({
      ai: "unchanged",
      runsLeft: 4,
    });
  });

  it("checks the cache before the caps and the gap, as queueAiPass does", () => {
    expect(previewOf(page, done, 0, 60_000).ai).toBe("unchanged");
  });

  it("takes a run when the text changed", () => {
    const edited = {
      ...page,
      sentences: [{ sid: "s1", text: "The API takes refunds over HTTPS." }],
    };
    expect(previewOf(edited, done, 4, 0)).toEqual({ ai: "runs", runsLeft: 4 });
  });

  it("does not reuse a section pass for the whole page", () => {
    const section = { ...done, promptVersion: `${done.promptVersion}@s1-s1` };
    expect(previewOf(page, section, 4, 0).ai).toBe("runs");
  });

  it("is rules only when no runs are left today", () => {
    expect(previewOf(page, null, 0, 0)).toEqual({
      ai: "none-left",
      runsLeft: 0,
    });
  });

  it("waits out the page's 2-minute gap", () => {
    expect(previewOf(page, null, 3, 30_000)).toEqual({
      ai: "wait",
      runsLeft: 3,
      waitMs: 30_000,
    });
  });

  it("gives no AI pass to an empty or too long page", () => {
    expect(previewOf({ ...page, sentences: [] }, null, 4, 0).ai).toBe("no-ai");
    const long = {
      ...page,
      sentences: [{ sid: "s1", text: "x".repeat(MAX_AI_CHARS + 1) }],
    };
    expect(previewOf(long, null, 4, 0).ai).toBe("no-ai");
  });
});
