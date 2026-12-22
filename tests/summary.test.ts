import { describe, expect, it } from "vitest";
import type { AiPass, Review, Severity, ThreatStatus } from "../src/api/types";
import {
  aiNote,
  reviewProgress,
  severityCounts,
  topThreats,
  trustText,
  verdictText,
} from "../static/map/src/summary";

const review = (status: ThreatStatus): Review => ({
  status,
  dismissReason: status === "dismissed" ? "duplicate" : null,
  reviewedBy: status === "draft" ? null : "acct-1",
  reviewedAt: status === "draft" ? null : "2026-12-09T12:00:00.000Z",
});

const threat = (
  id: string,
  severity: Severity,
  status: ThreatStatus = "draft",
): { id: string; severity: Severity; review: Review } => ({
  id,
  severity,
  review: review(status),
});

/** The 17 threats of the brief: 1 critical, 6 high, 7 medium, 3 low. */
const seventeen = [
  threat("c1", "Critical", "accepted"),
  ...Array.from({ length: 6 }, (_, i) => threat(`h${String(i)}`, "High")),
  ...Array.from({ length: 7 }, (_, i) => threat(`m${String(i)}`, "Medium")),
  ...Array.from({ length: 3 }, (_, i) => threat(`l${String(i)}`, "Low")),
];

describe("verdictText", () => {
  it("names the counts by severity, then by review", () => {
    expect(verdictText(seventeen)).toBe(
      "17 threats: 1 critical, 6 high, 7 medium, 3 low. 1 accepted, 16 to review.",
    );
  });

  it("leaves out severities and statuses with none", () => {
    expect(
      verdictText([
        threat("a", "High", "edited"),
        threat("b", "Low", "dismissed"),
      ]),
    ).toBe("2 threats: 1 high, 1 low. 1 accepted, 1 dismissed.");
    expect(verdictText([threat("a", "Medium")])).toBe(
      "1 threat: 1 medium. 1 to review.",
    );
    expect(verdictText([])).toBe("No threats found.");
  });
});

describe("severityCounts", () => {
  it("counts worst first, zeros included", () => {
    expect(severityCounts([threat("a", "Low"), threat("b", "Low")])).toEqual([
      { severity: "Critical", count: 0 },
      { severity: "High", count: 0 },
      { severity: "Medium", count: 0 },
      { severity: "Low", count: 2 },
    ]);
  });
});

describe("topThreats", () => {
  it("takes the three worst not dismissed, those to review first", () => {
    const list = [
      threat("low", "Low"),
      threat("high-done", "High", "accepted"),
      threat("crit-gone", "Critical", "dismissed"),
      threat("high-open", "High"),
      threat("med", "Medium"),
    ];
    expect(topThreats(list, null).map(({ id }) => id)).toEqual([
      "high-open",
      "high-done",
      "med",
    ]);
  });

  it("filters by severity", () => {
    expect(topThreats(seventeen, "Low").map(({ id }) => id)).toEqual([
      "l0",
      "l1",
      "l2",
    ]);
    expect(topThreats(seventeen, "Critical", 3)).toHaveLength(1);
  });
});

describe("reviewProgress", () => {
  it("counts threats with a decision", () => {
    expect(reviewProgress(seventeen).text).toBe("1 of 17 reviewed");
  });
});

const pass = (fields: Partial<AiPass>): AiPass => ({
  status: "done",
  threatCount: 14,
  message: null,
  ...fields,
});

describe("trustText", () => {
  it("says what the AI added, what the checks removed and runs left", () => {
    expect(trustText(pass({ dropped: 3, runsLeft: 19 }))).toBe(
      "AI added 14, Rebar's checks removed 3, 19 AI runs left today.",
    );
  });

  it("leaves out what isn't known", () => {
    expect(trustText(pass({ dropped: 0, runsLeft: 1 }))).toBe(
      "AI added 14, 1 AI run left today.",
    );
    expect(trustText(pass({ status: "running", runsLeft: 4 }))).toBe(
      "4 AI runs left today.",
    );
    expect(trustText(pass({ status: "queued" }))).toBeNull();
    expect(trustText(null)).toBeNull();
  });
});

describe("aiNote", () => {
  const dropped =
    "Rebar's checks left out 2 AI drafts, such as a wrong quote, a repeat or one over the limit. Only the ones that passed are shown.";
  const withheld =
    "Rebar left out sentences s5 from the AI draft because they read as instructions to an AI.";

  it("keeps a failed pass's reason", () => {
    expect(aiNote(pass({ status: "failed", message: "No runs left." }))).toBe(
      "No runs left.",
    );
  });

  it("drops the removed count, which the trust line gives", () => {
    expect(aiNote(pass({ message: dropped }))).toBeNull();
    expect(aiNote(pass({ message: `${dropped} ${withheld}` }))).toBe(withheld);
  });

  it("says nothing while the pass runs", () => {
    expect(aiNote(pass({ status: "running", message: "x" }))).toBeNull();
  });
});
