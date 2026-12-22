import { describe, expect, it } from "vitest";
import type { Review, Story, ThreatStatus } from "../src/api/types";
import type { SystemModel } from "../src/extract/model";
import {
  layoutMap,
  nameLines,
  partPin,
  partWords,
  pinsByNode,
  placeThreats,
  threatPin,
  type MapBox,
} from "../static/map/src/map";

const review = (status: ThreatStatus): Review => ({
  status,
  dismissReason: status === "dismissed" ? "duplicate" : null,
  reviewedBy: status === "draft" ? null : "acct-1",
  reviewedAt: status === "draft" ? null : "2026-12-04T12:00:00.000Z",
});

const story = (status: Story["status"]): Story => ({
  id: "10001",
  key: "SBX-1",
  status,
  statusName: null,
});

const threat = (
  status: ThreatStatus,
  storyStatus: Story["status"] | null = null,
  part = "Callback handler",
): { part: string; review: Review; story: Story | null } => ({
  part,
  review: review(status),
  story: storyStatus === null ? null : story(storyStatus),
});

describe("threatPin", () => {
  it.each([
    ["waiting for review", threat("draft"), "open"],
    ["accepted with no story", threat("accepted"), "open"],
    ["accepted, story to do", threat("accepted", "new"), "open"],
    [
      "accepted, story in progress",
      threat("accepted", "indeterminate"),
      "progress",
    ],
    ["accepted, story done", threat("accepted", "done"), "done"],
    ["dismissed", threat("dismissed"), "dismissed"],
  ] as const)("colors a threat %s as %s", (_, item, pin) => {
    expect(threatPin(item)).toBe(pin);
  });
});

describe("partPin", () => {
  it("takes the worst of a part's threats", () => {
    expect(
      partPin([
        threat("accepted", "done"),
        threat("accepted", "indeterminate"),
      ]),
    ).toBe("progress");
    expect(partPin([threat("accepted", "done"), threat("draft")])).toBe("open");
    expect(partPin([threat("dismissed"), threat("accepted", "done")])).toBe(
      "done",
    );
    expect(partPin([threat("dismissed")])).toBe("dismissed");
  });

  it("gives a part with no threats no pin", () => {
    expect(partPin([])).toBeNull();
  });
});

describe("partWords", () => {
  it("reads case, spacing, punctuation, filler words and plurals alike", () => {
    expect(partWords("  The Refunds   API ")).toEqual(["refund", "api"]);
    expect(partWords("refund-api")).toEqual(["refund", "api"]);
    expect(partWords("Policies & Rules")).toEqual(["policy", "and", "rule"]);
    expect(partWords("Access")).toEqual(["access"]);
  });
});

describe("placeThreats", () => {
  const component = (
    id: string,
    name: string,
  ): {
    id: string;
    name: string;
    kind: "process";
    boundary: null;
    source: string[];
  } => ({
    id,
    name,
    kind: "process" as const,
    boundary: null,
    source: ["s1"],
  });
  const model = {
    components: [
      component("c1", "Partner"),
      component("c2", "Callback  handler"),
      component("c3", "Refunds database"),
    ],
    flows: [],
    boundaries: [],
  };
  const named = (id: string, part: string): { id: string; part: string } => ({
    id,
    part,
  });

  it("matches name variants to the part on the map", () => {
    const { nodeOf, added, components } = placeThreats(model, [
      named("t1", " callback handler"),
      named("t2", "PARTNER"),
      named("t3", "The refund database"),
      named("t4", "Callback handlers"),
    ]);
    expect([...nodeOf]).toEqual([
      ["t1", "c2"],
      ["t2", "c1"],
      ["t3", "c3"],
      ["t4", "c2"],
    ]);
    expect(added.size).toBe(0);
    expect(components).toHaveLength(3);
  });

  it("matches a shorter or longer name when only one part fits", () => {
    const { nodeOf } = placeThreats(model, [
      named("t1", "Callback"),
      named("t2", "Callback handler service"),
    ]);
    expect(nodeOf.get("t1")).toBe("c2");
    expect(nodeOf.get("t2")).toBe("c2");
  });

  it("doesn't put a longer name on a one-word part", () => {
    const { nodeOf, added } = placeThreats(model, [
      named("t1", "Partner email"),
    ]);
    expect(nodeOf.get("t1")).toBe("added-1");
    expect(added.size).toBe(1);
  });

  it("adds a part for a threat whose part the map lacks", () => {
    const { nodeOf, added, components } = placeThreats(model, [
      named("t1", "Refund queue"),
    ]);
    expect(added).toEqual(new Set(["added-1"]));
    expect(nodeOf.get("t1")).toBe("added-1");
    expect(components.at(-1)).toMatchObject({
      id: "added-1",
      name: "Refund queue",
      boundary: null,
    });
  });

  it("adds a part, not a guess, when the name fits several parts", () => {
    const { nodeOf, added } = placeThreats(
      {
        ...model,
        components: [
          component("c1", "Refund service"),
          component("c2", "Refund database"),
        ],
      },
      [named("t1", "Refund")],
    );
    expect(nodeOf.get("t1")).toBe("added-1");
    expect(added.size).toBe(1);
  });

  it("adds one part for every threat that names it, never a duplicate", () => {
    const { nodeOf, components } = placeThreats(model, [
      named("t1", "Refund queue"),
      named("t2", "refund  queues"),
      named("t3", "Audit log"),
      named("t4", "Refund queue"),
    ]);
    expect(nodeOf.get("t1")).toBe("added-1");
    expect(nodeOf.get("t2")).toBe("added-1");
    expect(nodeOf.get("t4")).toBe("added-1");
    expect(nodeOf.get("t3")).toBe("added-2");
    const ids = components.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = components.map(({ name }) => partWords(name).join(" "));
    expect(new Set(names).size).toBe(names.length);
  });

  it("puts every threat on a part, with no model at all", () => {
    const threats = [
      named("t1", "Refund API"),
      named("t2", "Refunds API"),
      named("t3", "Admin screen"),
      named("t4", ""),
    ];
    const { nodeOf, components } = placeThreats(null, threats);
    const ids = new Set(components.map(({ id }) => id));
    for (const { id } of threats) {
      expect(ids.has(nodeOf.get(id) ?? "")).toBe(true);
    }
    expect(components.map(({ name }) => name)).toEqual([
      "Refund API",
      "Admin screen",
      "Unnamed part",
    ]);
  });

  it("gives the same map for the same input", () => {
    const threats = [named("t1", "Queue"), named("t2", "Partner")];
    expect(placeThreats(model, threats)).toEqual(placeThreats(model, threats));
  });
});

describe("pinsByNode", () => {
  it("pins each part by the worst of the threats placed on it", () => {
    const placement = placeThreats(
      {
        components: [
          {
            id: "c1",
            name: "Partner",
            kind: "external",
            boundary: null,
            source: [],
          },
          {
            id: "c2",
            name: "Callback handler",
            kind: "process",
            boundary: null,
            source: [],
          },
        ],
        flows: [],
        boundaries: [],
      },
      [
        { id: "t1", part: "callback handler" },
        { id: "t2", part: "Partner" },
        { id: "t3", part: "PARTNER" },
        { id: "t4", part: "Refund queue" },
      ],
    );
    const pins = pinsByNode(placement, [
      { id: "t1", ...threat("accepted", "done") },
      { id: "t2", ...threat("accepted", "done") },
      { id: "t3", ...threat("draft") },
      { id: "t4", ...threat("dismissed") },
    ]);
    expect(pins).toEqual(
      new Map([
        ["c2", "done"],
        ["c1", "open"],
        ["added-1", "dismissed"],
      ]),
    );
  });
});

describe("layoutMap", () => {
  const model: SystemModel = {
    boundaries: [
      { id: "b1", name: "Public internet", source: ["s1"] },
      { id: "b2", name: "Payments cloud", source: ["s2"] },
      { id: "b3", name: "Nobody here", source: ["s3"] },
    ],
    components: [
      {
        id: "c1",
        name: "Partner",
        kind: "external",
        boundary: "b1",
        source: ["s1"],
      },
      {
        id: "c2",
        name: "Callback handler",
        kind: "process",
        boundary: "b2",
        source: ["s2"],
      },
      {
        id: "c3",
        name: "Refunds database with a very long name indeed",
        kind: "store",
        boundary: "b2",
        source: ["s2"],
      },
      {
        id: "c4",
        name: "Operations team",
        kind: "external",
        boundary: null,
        source: ["s3"],
      },
    ],
    flows: [
      {
        id: "f1",
        from: "c1",
        to: "c2",
        data: "Refund callback",
        crossesBoundary: true,
        source: ["s1"],
      },
      {
        id: "f2",
        from: "c2",
        to: "c3",
        data: "Refund row",
        crossesBoundary: false,
        source: ["s2"],
      },
      {
        id: "f3",
        from: "c3",
        to: "c4",
        data: "Nightly report",
        crossesBoundary: true,
        source: ["s3"],
      },
      {
        id: "f4",
        from: "c3",
        to: "c9",
        data: "To a part that isn't there",
        crossesBoundary: true,
        source: ["s3"],
      },
    ],
    assumptions: [],
  };
  const layout = layoutMap(model);
  const box = (id: string): MapBox => {
    const found = layout.boxes.find((item) => item.id === id);
    if (found === undefined) {
      throw new Error(`No box ${id}`);
    }
    return found;
  };
  const inside = (
    item: MapBox,
    zone: { x: number; y: number; width: number; height: number },
  ): boolean =>
    item.x >= zone.x &&
    item.y >= zone.y &&
    item.x + item.width <= zone.x + zone.width &&
    item.y + item.height <= zone.y + zone.height;

  it("draws a box for every component, inside the drawing", () => {
    expect(layout.boxes.map(({ id }) => id)).toEqual(["c1", "c2", "c3", "c4"]);
    for (const item of layout.boxes) {
      expect(item.x).toBeGreaterThanOrEqual(0);
      expect(item.y).toBeGreaterThanOrEqual(0);
      expect(item.x + item.width).toBeLessThanOrEqual(layout.width);
      expect(item.y + item.height).toBeLessThanOrEqual(layout.height);
    }
  });

  it("draws a long name in full on two lines, with no ellipsis", () => {
    const long = box("c3");
    expect(long.lines).toEqual([
      "Refunds database with a",
      "very long name indeed",
    ]);
    expect(long.lines.join(" ")).toBe(long.name);
    expect(long.lines.join("")).not.toContain("…");
    const widest = Math.max(...long.lines.map((line) => line.length));
    expect(long.width).toBeGreaterThanOrEqual(widest * 7.5);
    expect(box("c1").lines).toEqual(["Partner"]);
  });

  it("draws an arrow for every flow whose ends are on the map", () => {
    expect(layout.arrows.map(({ id }) => id)).toEqual(["f1", "f2", "f3"]);
    for (const arrow of layout.arrows) {
      expect(arrow.points.length).toBeGreaterThanOrEqual(2);
    }
    expect(layout.arrows.map(({ crossesBoundary }) => crossesBoundary)).toEqual(
      [true, false, true],
    );
  });

  it("draws an outline around each boundary's parts, and none for an empty one", () => {
    expect(layout.zones.map(({ id }) => id)).toEqual(["b1", "b2"]);
    const [internet, cloud] = layout.zones;
    if (internet === undefined || cloud === undefined) {
      throw new Error("Missing zones");
    }
    expect(inside(box("c1"), internet)).toBe(true);
    expect(inside(box("c2"), cloud)).toBe(true);
    expect(inside(box("c3"), cloud)).toBe(true);
    expect(inside(box("c1"), cloud)).toBe(false);
    expect(inside(box("c4"), internet) || inside(box("c4"), cloud)).toBe(false);
  });

  it("lays out an empty model as an empty drawing", () => {
    const empty = layoutMap({ components: [], flows: [], boundaries: [] });
    expect(empty.boxes).toEqual([]);
    expect(empty.arrows).toEqual([]);
    expect(empty.zones).toEqual([]);
  });
});

describe("nameLines", () => {
  it("keeps a short name on one line", () => {
    expect(nameLines("Refunds API")).toEqual(["Refunds API"]);
  });

  it("splits a long name at the space nearest the middle", () => {
    expect(nameLines("Kubernetes API server admission plugins")).toEqual([
      "Kubernetes API server",
      "admission plugins",
    ]);
  });

  it("never cuts a long single word", () => {
    expect(nameLines("Supercalifragilisticexpialidocious")).toEqual([
      "Supercalifragilisticexpialidocious",
    ]);
  });
});
