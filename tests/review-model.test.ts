import { describe, expect, it } from "vitest";
import type {
  ReviewedThreat,
  Sentence,
  Severity,
  ThreatStatus,
} from "../src/api/types";
import { reviewKey } from "../static/map/src/keys";
import { placeThreats } from "../static/map/src/map";
import {
  THREAT_PARAM,
  anchors,
  createButton,
  linkedThreat,
  pageOrder,
  pageRows,
  pinsByRow,
  positionText,
  sectionOf,
  stepThreat,
  threatLink,
} from "../static/map/src/review-model";
import { reviewProgress } from "../static/map/src/summary";

const sentences: Sentence[] = [
  { sid: "s1", text: "The API is public." },
  { sid: "s2", text: "It takes refunds." },
  { sid: "s3", text: "A worker pays them." },
  { sid: "s4", text: "Admins approve big ones." },
];

const sections = [
  { heading: null, from: "s1", to: "s2" },
  { heading: "Approval", from: "s3", to: "s4" },
];

const threat = (
  id: string,
  severity: Severity,
  source: string[],
  status: ThreatStatus = "draft",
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
  source,
  mitigation: "",
  acceptanceCriteria: [],
  origin: "rule",
  quotes: source.map(
    (sid) => sentences.find((sentence) => sentence.sid === sid)?.text ?? "",
  ),
  review: {
    status,
    dismissReason: null,
    reviewedBy: null,
    reviewedAt: null,
  },
  current: true,
  story: null,
});

describe("pageRows", () => {
  const blocks = [
    { kind: "heading" as const, text: "Overview", level: 1, sids: [] },
    { kind: "paragraph" as const, sids: ["s1", "s2"] },
    { kind: "bullet" as const, sids: ["s3", "s4"] },
  ];

  it("uses the page's blocks when they match the saved sentences", () => {
    expect(pageRows(blocks, sentences, sections)).toEqual(blocks);
  });

  it("falls back to one row per sentence, labelled with its section", () => {
    expect(pageRows(null, sentences, sections)).toEqual([
      { kind: "paragraph", sids: ["s1"] },
      { kind: "paragraph", sids: ["s2"] },
      { kind: "paragraph", sids: ["s3"], label: "Approval" },
      { kind: "paragraph", sids: ["s4"], label: "Approval" },
    ]);
  });

  it("falls back when a block names a sentence the draft doesn't have", () => {
    const rows = pageRows(
      [{ kind: "paragraph", sids: ["s1", "s9"] }],
      sentences,
      [],
    );
    expect(rows.map(({ sids }) => sids)).toEqual([
      ["s1"],
      ["s2"],
      ["s3"],
      ["s4"],
    ]);
  });

  it("names a sentence's section", () => {
    expect(sectionOf("s4", sections)).toBe("Approval");
    expect(sectionOf("s1", sections)).toBeNull();
    expect(sectionOf("s9", sections)).toBeNull();
  });
});

describe("page order and pins", () => {
  const threats = [
    threat("late", "Low", ["s4"]),
    threat("gone", "Critical", ["s2"]),
    threat("first-low", "Low", ["s1"]),
    threat("first-high", "High", ["s3", "s1"]),
  ];
  // "gone" quotes a sentence that changed since.
  const gone = threats[1];
  if (gone !== undefined) {
    gone.quotes = ["Text that left the page."];
  }
  const anchorOf = anchors(threats, sentences);

  it("anchors each threat at its first sentence still on the page", () => {
    expect(Object.fromEntries(anchorOf)).toEqual({
      late: "s4",
      "first-low": "s1",
      "first-high": "s1",
    });
  });

  it("orders by sentence, worst first within one, gone last", () => {
    expect(pageOrder(threats, anchorOf).map(({ id }) => id)).toEqual([
      "first-high",
      "first-low",
      "late",
      "gone",
    ]);
  });

  it("puts each pin in the block that holds its sentence", () => {
    const rows = pageRows(
      [
        { kind: "heading", text: "Overview", level: 1, sids: [] },
        { kind: "paragraph", sids: ["s1", "s2"] },
        { kind: "bullet", sids: ["s3", "s4"] },
      ],
      sentences,
      sections,
    );
    expect(pinsByRow(rows, pageOrder(threats, anchorOf), anchorOf)).toEqual([
      [],
      ["first-high", "first-low"],
      ["late"],
    ]);
  });
});

describe("stepping through threats", () => {
  const order = Array.from({ length: 17 }, (_, index) => ({
    id: `t${String(index + 1)}`,
  }));

  it("says where the picked threat is in page order, as 11 of 17", () => {
    expect(positionText(order, "t11")).toBe("11 of 17");
    expect(positionText(order, "nope")).toBe("");
  });

  it("steps forward and back, stopping at the ends", () => {
    expect(stepThreat(order, "t11", 1)).toBe("t12");
    expect(stepThreat(order, "t11", -1)).toBe("t10");
    expect(stepThreat(order, "t17", 1)).toBe("t17");
    expect(stepThreat(order, "t1", -1)).toBe("t1");
  });

  it("starts at an end when nothing is picked", () => {
    expect(stepThreat(order, null, 1)).toBe("t1");
    expect(stepThreat(order, null, -1)).toBe("t17");
    expect(stepThreat([], null, 1)).toBeNull();
  });
});

describe("the top bar", () => {
  it("counts reviewed threats", () => {
    expect(
      reviewProgress([
        threat("a", "Low", ["s1"], "accepted"),
        threat("b", "Low", ["s1"], "dismissed"),
        threat("c", "Low", ["s1"]),
      ]).text,
    ).toBe("2 of 3 reviewed");
  });

  it("disables Create stories at 0", () => {
    expect(createButton(0)).toEqual({
      label: "Create 0 stories",
      disabled: true,
    });
    expect(createButton(1)).toEqual({
      label: "Create 1 story",
      disabled: false,
    });
    expect(createButton(4)).toEqual({
      label: "Create 4 stories",
      disabled: false,
    });
  });
});

describe("the deep link", () => {
  const threats = [{ id: "ai-3" }, { id: "callback-spoofing" }];

  it("takes a well-formed id of a threat on the page", () => {
    expect(linkedThreat("ai-3", threats)).toBe("ai-3");
    expect(linkedThreat("callback-spoofing", threats)).toBe(
      "callback-spoofing",
    );
  });

  it.each([
    ["an unknown id", "ai-99"],
    ["a number", 3],
    ["null", null],
    ["an empty string", ""],
    ["a path", "../ai-3"],
    ["a query", "ai-3?x=1"],
    ["markup", "<b>ai-3</b>"],
    ["an id too long", `a${"b".repeat(64)}`],
  ])("ignores %s", (_, value) => {
    expect(linkedThreat(value, threats)).toBeNull();
  });

  it("puts the threat on the page address", () => {
    expect(
      threatLink("https://one.atlassian.net/wiki/spaces/RD/pages/1", "ai-3"),
    ).toBe(
      `https://one.atlassian.net/wiki/spaces/RD/pages/1?${THREAT_PARAM}=ai-3`,
    );
    expect(threatLink("https://x.net/wiki/p?a=1", "ai-3")).toBe(
      "https://x.net/wiki/p?a=1&rebarThreat=ai-3",
    );
  });

  it("leaves an address that doesn't parse as it was", () => {
    expect(threatLink("not a url", "ai-3")).toBe("not a url");
  });
});

describe("keys in the review", () => {
  const press = (
    key: string,
    target: object = { tagName: "BODY" },
    formOpen = false,
  ): ReturnType<typeof reviewKey> =>
    reviewKey(
      {
        key,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        target: target as EventTarget,
      },
      formOpen,
    );

  it("steps with the arrows as well as j and k", () => {
    expect(press("ArrowDown")).toBe("next");
    expect(press("ArrowRight")).toBe("next");
    expect(press("ArrowUp")).toBe("previous");
    expect(press("ArrowLeft")).toBe("previous");
  });

  it("ignores the arrows in a field, in a form, and while a form is open", () => {
    expect(press("ArrowDown", { tagName: "INPUT" })).toBeNull();
    expect(press("ArrowUp", { tagName: "SELECT" })).toBeNull();
    expect(
      press("ArrowDown", { tagName: "INPUT", closest: () => ({}) }),
    ).toBeNull();
    expect(press("ArrowDown", { tagName: "BUTTON" }, true)).toBeNull();
    expect(press("j", { tagName: "BUTTON" }, true)).toBeNull();
  });
});

describe("threats and the map agree", () => {
  it("pins every threat to a map part, adding parts the model lacks", () => {
    const threats = [
      threat("a", "High", ["s1"], "draft", "Refunds API"),
      threat("b", "Low", ["s3"], "draft", "Refund worker"),
      threat("c", "Low", ["s4"], "draft", "Approval step"),
    ];
    const placement = placeThreats(
      {
        components: [
          {
            id: "c1",
            name: "Refunds API",
            kind: "process",
            boundary: null,
            source: ["s1"],
          },
          {
            id: "c2",
            name: "Refund worker",
            kind: "process",
            boundary: null,
            source: ["s3"],
          },
        ],
        flows: [],
        boundaries: [],
      },
      threats,
    );
    const ids = new Set(placement.components.map(({ id }) => id));
    for (const { id } of threats) {
      expect(ids.has(placement.nodeOf.get(id) ?? "")).toBe(true);
    }
  });
});
