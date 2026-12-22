import { describe, expect, it } from "vitest";
import type {
  AiPass,
  ReviewedThreat,
  Severity,
  ThreatStatus,
} from "../src/api/types";
import {
  BLOCK_GAP,
  busiestPart,
  draftedText,
  footerFacts,
  headline,
  reviewedLine,
  scoreBlocks,
  sentenceLine,
  worstOpenThreat,
} from "../static/map/src/scorecard";

type Mini = Pick<
  ReviewedThreat,
  "id" | "severity" | "review" | "story" | "origin" | "part"
>;

const threat = (
  id: string,
  severity: Severity,
  status: ThreatStatus = "draft",
  extra: Partial<Mini> = {},
): Mini => ({
  id,
  severity,
  part: "API",
  origin: "rule",
  story: null,
  review: {
    status,
    dismissReason: null,
    reviewedBy: null,
    reviewedAt: null,
  },
  ...extra,
});

describe("scoreBlocks", () => {
  const threats = [
    threat("l1", "Low"),
    threat("h1", "High", "accepted"),
    threat("c1", "Critical"),
    threat("m1", "Medium"),
    threat("h2", "High"),
  ];
  const { blocks, total } = scoreBlocks(threats);

  it("orders blocks critical to low, list order among equals", () => {
    expect(blocks.map(({ id }) => id)).toEqual(["c1", "h1", "h2", "m1", "l1"]);
  });

  it("makes a critical block twice as wide as the others", () => {
    const [critical, high] = blocks;
    expect(critical?.width).toBe(2 * (high?.width ?? 0));
    expect(
      blocks
        .filter(({ severity }) => severity !== "Critical")
        .map(({ width }) => width),
    ).toEqual([1, 1, 1, 1]);
  });

  it("lays blocks out side by side with a gap", () => {
    expect(blocks.map(({ x }) => x)).toEqual([
      0,
      2 + BLOCK_GAP,
      3 + 2 * BLOCK_GAP,
      4 + 3 * BLOCK_GAP,
      5 + 4 * BLOCK_GAP,
    ]);
    expect(total).toBe(6 + 4 * BLOCK_GAP);
  });

  it("marks decided threats as not open", () => {
    expect(blocks.find(({ id }) => id === "h1")?.open).toBe(false);
    expect(blocks.find(({ id }) => id === "h2")?.open).toBe(true);
  });

  it("has no blocks and no width for no threats", () => {
    expect(scoreBlocks([])).toEqual({ blocks: [], total: 0 });
  });
});

describe("worstOpenThreat", () => {
  it("picks the worst threat still to review", () => {
    const picked = worstOpenThreat([
      threat("m1", "Medium"),
      threat("c1", "Critical", "accepted"),
      threat("h1", "High"),
      threat("h2", "High"),
    ]);
    expect(picked?.id).toBe("h1");
  });

  it("never picks a dismissed or accepted threat", () => {
    expect(
      worstOpenThreat([
        threat("c1", "Critical", "dismissed"),
        threat("h1", "High", "edited"),
        threat("l1", "Low"),
      ])?.id,
    ).toBe("l1");
  });

  it("is null when every threat has a decision", () => {
    expect(
      worstOpenThreat([
        threat("c1", "Critical", "accepted"),
        threat("l1", "Low", "dismissed"),
      ]),
    ).toBeNull();
  });
});

describe("draftedText", () => {
  const at = "2026-12-09T18:00:00.000Z";
  const base = Date.parse(at);

  it.each([
    [0, "Drafted just now from version 3"],
    [59_000, "Drafted just now from version 3"],
    [60_000, "Drafted 1 min ago from version 3"],
    [12 * 60_000 + 30_000, "Drafted 12 min ago from version 3"],
    [59 * 60_000, "Drafted 59 min ago from version 3"],
    [60 * 60_000, "Drafted 1 h ago from version 3"],
    [23 * 3_600_000, "Drafted 23 h ago from version 3"],
    [48 * 3_600_000, "Drafted on Dec 9 from version 3"],
  ])("after %i ms reads %s", (elapsed, text) => {
    expect(draftedText(at, 3, base + elapsed)).toBe(text);
  });

  it("never reads as the future when the clock is behind", () => {
    expect(draftedText(at, 3, base - 90_000)).toBe(
      "Drafted just now from version 3",
    );
  });

  it("says only the version when the time is unknown", () => {
    expect(draftedText(undefined, 4, base)).toBe("Drafted from version 4");
  });
});

describe("headline", () => {
  const rd = { projectKey: "RD" };

  it("counts the threats still to review", () => {
    expect(
      headline([threat("a", "High"), threat("b", "Low", "accepted")], rd),
    ).toEqual({ kind: "open", count: 1, label: "threat to review" });
    expect(headline([threat("a", "High"), threat("b", "Low")], rd)).toEqual({
      kind: "open",
      count: 2,
      label: "threats to review",
    });
  });

  it("counts the stories in the Jira project once all are reviewed", () => {
    const story = {
      id: "1",
      key: "RD-1",
      status: "new" as const,
      statusName: null,
    };
    expect(
      headline(
        [
          threat("a", "High", "accepted", { story }),
          threat("b", "Low", "accepted", { story: { ...story, id: "2" } }),
          threat("c", "Low", "dismissed"),
        ],
        rd,
      ),
    ).toEqual({ kind: "reviewed", count: 2, label: "stories in RD" });
  });

  it("counts the reviews when no story is made yet", () => {
    expect(
      headline(
        [threat("a", "High", "accepted"), threat("b", "Low", "dismissed")],
        null,
      ),
    ).toEqual({ kind: "reviewed", count: 2, label: "threats reviewed" });
  });

  it("says nothing was found for no threats", () => {
    expect(headline([], rd)).toEqual({
      kind: "empty",
      count: 0,
      label: "threats found",
    });
  });
});

describe("busiestPart", () => {
  const partOf = (t: Mini): string => t.part;

  it("names the part with the most threats", () => {
    expect(
      busiestPart(
        [
          threat("a", "Low", "draft", { part: "Queue" }),
          threat("b", "Low", "draft", { part: "API" }),
          threat("c", "Low", "draft", { part: "API" }),
        ],
        partOf,
      ),
    ).toEqual({ name: "API", count: 2 });
  });

  it("is null when no part has two threats", () => {
    expect(
      busiestPart(
        [
          threat("a", "Low", "draft", { part: "Queue" }),
          threat("b", "Low", "draft", { part: "API" }),
        ],
        partOf,
      ),
    ).toBeNull();
  });
});

describe("sentenceLine", () => {
  const sections = [
    { heading: null, from: "s1", to: "s3" },
    { heading: "Data", from: "s4", to: "s12" },
  ];

  it("names the section a sentence is under", () => {
    expect(sentenceLine("s12", sections)).toBe("Sentence s12, under Data");
    expect(sentenceLine("s2", sections)).toBe(
      "Sentence s2, before the first heading",
    );
  });

  it("gives only the sentence when the section is unknown", () => {
    expect(sentenceLine("s30", sections)).toBe("Sentence s30");
    expect(sentenceLine("s4", [])).toBe("Sentence s4");
  });
});

describe("footerFacts", () => {
  const threats = [
    threat("a", "High"),
    threat("b", "Low", "draft", { origin: "ai" }),
    threat("c", "Low", "draft", { origin: "ai" }),
  ];
  const done: AiPass = {
    status: "done",
    threatCount: 2,
    message: null,
    runsLeft: 17,
    dropped: 3,
  };

  it("lists both passes, the checks, the runs left and the project", () => {
    expect(footerFacts(threats, done, { projectKey: "RD" })).toEqual([
      "Rule pack 1",
      "AI 2",
      "3 AI drafts failed Rebar's checks",
      "17 AI runs left today",
      "Stories go to RD",
    ]);
  });

  it("says one AI draft failed the checks in the singular", () => {
    expect(footerFacts(threats, { ...done, dropped: 1 }, null)).toContain(
      "1 AI draft failed Rebar's checks",
    );
  });

  it("says when there was no AI pass, or it was skipped", () => {
    expect(footerFacts(threats.slice(0, 1), null, null)).toEqual([
      "Rule pack 1",
      "No AI pass",
      "No Jira project yet",
    ]);
    expect(
      footerFacts(
        threats.slice(0, 1),
        { status: "failed", threatCount: 0, message: "x", runsLeft: 1 },
        null,
      ),
    ).toEqual([
      "Rule pack 1",
      "AI pass skipped",
      "1 AI run left today",
      "No Jira project yet",
    ]);
  });

  it("counts threats people added", () => {
    expect(
      footerFacts(
        [threat("p", "Low", "draft", { origin: "person" })],
        null,
        null,
      ),
    ).toContain("Added by people 1");
  });
});

describe("reviewedLine", () => {
  it("counts the threats with a decision", () => {
    expect(
      reviewedLine([
        threat("a", "High", "accepted"),
        threat("b", "Low", "dismissed"),
        threat("c", "Low"),
      ]),
    ).toBe("Reviewed so far: 2 of 3");
  });
});
