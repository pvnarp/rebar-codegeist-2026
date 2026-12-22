import { describe, expect, it } from "vitest";
import type {
  DismissReason,
  ReviewedThreat,
  Severity,
  Story,
  ThreatStatus,
} from "../src/api/types";
import { storyDescription, storyWhy } from "../src/jira/story-body";
import {
  chipWidth,
  fitChips,
  flagTitle,
  hasPart,
  partChips,
  storyStats,
  storyStatus,
  trailStart,
} from "../static/map/src/stories-map";

const threat = (
  id: string,
  severity: Severity,
  status: ThreatStatus,
  key: string | null = null,
  reason: DismissReason | null = null,
  part = "Refunds API",
): ReviewedThreat => ({
  id,
  part,
  stride: "T",
  title: `Threat ${id}`,
  attackStory: [],
  likelihood: { level: "low", why: "" },
  impact: { level: "low", why: "" },
  severity,
  source: ["s1"],
  mitigation: "",
  acceptanceCriteria: [],
  origin: "rule",
  quotes: ["The API is public."],
  review: {
    status,
    dismissReason: reason,
    reviewedBy: null,
    reviewedAt: null,
  },
  current: true,
  story:
    key === null
      ? null
      : { id: `id-${key}`, key, status: "new", statusName: null },
});

describe("partChips", () => {
  it("puts story keys worst first, then counts dismissed and open", () => {
    const threats = [
      threat("a", "Low", "accepted", "RD-1"),
      threat("b", "Critical", "accepted", "RD-2"),
      threat("c", "High", "dismissed", null, "duplicate"),
      threat("d", "Medium", "draft"),
      threat("e", "High", "accepted"),
      threat("f", "High", "draft"),
    ];
    const nodeOf = new Map([
      ["a", "p1"],
      ["b", "p1"],
      ["c", "p1"],
      ["d", "p1"],
      ["e", "p1"],
      ["f", "p2"],
    ]);
    const chips = partChips(nodeOf, threats);
    const p1 = chips.get("p1");
    expect(p1?.stories.map(({ id }) => id)).toEqual(["b", "a"]);
    expect(p1?.dismissed).toBe(1);
    // An accepted threat with no story yet is still open.
    expect(p1?.open).toBe(2);
    expect(chips.get("p2")).toEqual({ stories: [], dismissed: 0, open: 1 });
  });

  it("skips threats with no part on the map", () => {
    const chips = partChips(new Map(), [threat("a", "Low", "draft")]);
    expect(chips.size).toBe(0);
  });
});

describe("storyStats", () => {
  it("counts stories, reasoned dismissals and the rest as open", () => {
    expect(
      storyStats([
        threat("a", "Low", "accepted", "RD-1"),
        threat("b", "High", "edited", "RD-2"),
        threat("c", "High", "dismissed", null, "accepted_risk"),
        threat("d", "High", "dismissed"),
        threat("e", "Medium", "accepted"),
        threat("f", "Medium", "draft"),
      ]),
    ).toEqual({ created: 2, dismissed: 1, open: 2 });
  });
});

describe("trailStart", () => {
  it("starts on the worst threat with a story", () => {
    expect(
      trailStart([
        threat("a", "Low", "accepted", "RD-1"),
        threat("b", "Critical", "draft"),
        threat("c", "High", "accepted", "RD-2"),
      ]),
    ).toBe("c");
  });

  it("has no start without a story", () => {
    expect(trailStart([threat("a", "High", "accepted")])).toBeNull();
  });
});

describe("flagTitle", () => {
  it("names the count and the project from the keys", () => {
    expect(flagTitle(["RD-11", "RD-12", "RD-13"])).toBe(
      "3 stories created in Jira project RD",
    );
    expect(flagTitle(["MY-PROJ-4"])).toBe(
      "1 story created in Jira project MY-PROJ",
    );
  });

  it("shows no flag when nothing was made", () => {
    expect(flagTitle([])).toBeNull();
  });
});

describe("storyStatus", () => {
  it("uses Jira's name, else the category", () => {
    const story: Story = {
      id: "1",
      key: "RD-1",
      status: "indeterminate",
      statusName: "In Review",
    };
    expect(storyStatus(story)).toBe("In Review");
    expect(storyStatus({ ...story, statusName: null })).toBe("In progress");
  });
});

describe("fitChips", () => {
  const chips = {
    stories: [
      threat("a", "High", "accepted", "RD-1"),
      threat("b", "High", "accepted", "RD-2"),
      threat("c", "High", "accepted", "RD-3"),
    ],
    dismissed: 1,
    open: 2,
  };

  it("shows every key when there is room", () => {
    expect(fitChips(chips, 1000)).toEqual({
      keys: chips.stories,
      more: 0,
    });
  });

  it("cuts keys first and keeps at least one", () => {
    const counts = chipWidth("Dismissed") + chipWidth("2 open") + 8;
    const room = counts + chipWidth("RD-1") + chipWidth("+2") + 8;
    expect(fitChips(chips, room)).toEqual({
      keys: chips.stories.slice(0, 1),
      more: 2,
    });
    expect(fitChips(chips, 0).keys).toHaveLength(1);
  });
});

describe("hasPart", () => {
  it("is false for a blank part name", () => {
    expect(hasPart({ part: "  " })).toBe(false);
    expect(hasPart({ part: "Refunds API" })).toBe(true);
  });
});

describe("storyWhy", () => {
  it("is the story description's first line", () => {
    const accepted = threat("a", "High", "accepted", "RD-1");
    const first = storyDescription(accepted, null).content?.[0];
    expect(first?.content?.[0]?.text).toBe(storyWhy(accepted));
    expect(storyWhy(accepted)).toBe(
      "High tampering threat to Refunds API, accepted in a Rebar threat model review.",
    );
  });
});
