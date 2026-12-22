import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import type {
  Boundary,
  Component,
  Flow,
  SavedSystemModel,
  SystemModel,
} from "../src/extract/model";
import {
  FOCUS_PAD,
  MIN_NAME_PX,
  NAME_SIZE,
  drawnBounds,
  fitFocus,
  focusModel,
  type FocusFit,
} from "../static/map/src/map";
import { ThreatMap } from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

const part = (
  id: string,
  name: string,
  boundary: string | null,
): Component => ({
  id,
  name,
  kind: "process",
  boundary,
  source: [],
});
const flow = (id: string, from: string, to: string, data: string): Flow => ({
  id,
  from,
  to,
  data,
  crossesBoundary: false,
  source: [],
});
const zone = (id: string, name: string): Boundary => ({ id, name, source: [] });

type Model = Pick<SystemModel, "components" | "flows" | "boundaries">;

// c2 talks to c1, c3 and c4; c5 and c6 are two flows away from c2.
const model: Model = {
  components: [
    part("c1", "Website", "z1"),
    part("c2", "Refunds API", "z2"),
    part("c3", "Refunds database", "z2"),
    part("c4", "Payment provider", "z3"),
    part("c5", "Admin console", "z4"),
    part("c6", "Card vault", "z3"),
  ],
  flows: [
    flow("f1", "c1", "c2", "Refund request with order number and card"),
    flow("f2", "c2", "c3", "Refund row and audit trail entry"),
    flow("f3", "c2", "c4", "Payout instruction with bank details"),
    flow("f4", "c5", "c3", "Manual refund override"),
    flow("f5", "c4", "c6", "Card token lookup"),
  ],
  boundaries: [
    zone("z1", "Customer browser and device"),
    zone("z2", "Rebar payments cloud tenancy"),
    zone("z3", "Payment provider network"),
    zone("z4", "Back office"),
  ],
};

const ids = (list: readonly { id: string }[]): string[] =>
  list.map(({ id }) => id).sort();

/** Every drawn rectangle of the fit, in screen px from the SVG's corner. */
function onScreen(fit: FocusFit): {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
} {
  const bounds = drawnBounds(fit.layout);
  return {
    x0: (bounds.x - fit.box.x) * fit.scale,
    y0: (bounds.y - fit.box.y) * fit.scale,
    x1: (bounds.x + bounds.w - fit.box.x) * fit.scale,
    y1: (bounds.y + bounds.h - fit.box.y) * fit.scale,
  };
}

/**
 * Whether the fit's layout, with every label, cannot fit the frame with
 * FOCUS_PAD on each side and names at MIN_NAME_PX: worked out from the
 * drawn bounds, not from the fit's own scale or strip.
 */
function tooBig(
  fit: FocusFit,
  frame: { width: number; height: number },
): boolean {
  const bounds = drawnBounds(fit.layout);
  const least = MIN_NAME_PX / NAME_SIZE;
  return (
    bounds.w * least > frame.width - 2 * FOCUS_PAD + 1e-6 ||
    bounds.h * least > frame.height - 2 * FOCUS_PAD + 1e-6
  );
}

/** Screen px per drawing unit, from the SVG's size and view box. */
const drawnScale = (fit: FocusFit): number =>
  Math.min(fit.width / fit.box.w, fit.height / fit.box.h);

describe("focusModel", () => {
  it("keeps the part, the parts one flow away, the flows between them and their boundaries", () => {
    const focus = focusModel(model, "c2");
    expect(ids(focus.components)).toEqual(["c1", "c2", "c3", "c4"]);
    // f4 (c5 to c3) and f5 (c4 to c6) reach parts two flows away.
    expect(ids(focus.flows)).toEqual(["f1", "f2", "f3"]);
    expect(ids(focus.boundaries)).toEqual(["z1", "z2", "z3"]);
  });

  it("keeps a flow between two neighbours, in either direction", () => {
    const focus = focusModel(
      { ...model, flows: [...model.flows, flow("f6", "c3", "c1", "Echo")] },
      "c2",
    );
    expect(ids(focus.flows)).toEqual(["f1", "f2", "f3", "f6"]);
  });

  it("draws a part with no flows on its own", () => {
    const focus = focusModel(
      { ...model, components: [...model.components, part("x", "Loner", null)] },
      "x",
    );
    expect(ids(focus.components)).toEqual(["x"]);
    expect(focus.flows).toEqual([]);
    expect(focus.boundaries).toEqual([]);
  });
});

describe("fitFocus", () => {
  const frames = [
    { width: 960, height: 250 },
    { width: 1300, height: 250 },
    { width: 800, height: 250 },
    { width: 452, height: 150 },
    { width: 300, height: 150 },
  ];

  it("leaves 16 px between the edge and every part, label and arrow, or shows the strip", () => {
    expect(FOCUS_PAD).toBe(16);
    let strips = 0;
    let drawnCount = 0;
    for (const id of ["c2", "c4", "c6"]) {
      for (const frame of frames) {
        const fit = fitFocus(focusModel(model, id), frame);
        const at = `${id} ${String(frame.width)}x${String(frame.height)}`;
        // The SVG is the frame's size: nothing scrolls.
        expect(fit.width, at).toBe(frame.width);
        expect(fit.height, at).toBe(frame.height);
        // The strip only where the drawing truly cannot fit.
        expect(fit.strip, at).toBe(tooBig(fit, frame));
        if (fit.strip) {
          strips += 1;
          continue;
        }
        drawnCount += 1;
        const drawn = onScreen(fit);
        expect(drawn.x0, at).toBeGreaterThanOrEqual(FOCUS_PAD - 0.01);
        expect(drawn.y0, at).toBeGreaterThanOrEqual(FOCUS_PAD - 0.01);
        expect(drawn.x1, at).toBeLessThanOrEqual(fit.width - FOCUS_PAD + 0.01);
        expect(drawn.y1, at).toBeLessThanOrEqual(fit.height - FOCUS_PAD + 0.01);
      }
    }
    // Both cases happen over these frames: neither is the only answer.
    expect(drawnCount).toBeGreaterThan(0);
    expect(strips).toBeGreaterThan(0);
  });

  it("fits a small focus view inside the band without scrolling", () => {
    const fit = fitFocus(focusModel(model, "c6"), { width: 960, height: 250 });
    expect(fit.strip).toBe(false);
    expect(fit.width).toBe(960);
    expect(fit.height).toBe(250);
  });

  it("never draws part names under 11 px: it shows the strip instead", () => {
    for (const id of ["c1", "c2", "c3", "c4", "c5", "c6"]) {
      for (let width = 200; width <= 1400; width += 100) {
        for (const height of [150, 250]) {
          const frame = { width, height };
          const fit = fitFocus(focusModel(model, id), frame);
          const at = `${id} ${String(width)}x${String(height)}`;
          if (fit.strip) {
            // The strip only when 11 px names cannot fit.
            expect(tooBig(fit, frame), at).toBe(true);
          } else {
            // Drawn, names are 11 px or more on screen.
            expect(drawnScale(fit) * NAME_SIZE, at).toBeGreaterThanOrEqual(
              MIN_NAME_PX - 1e-9,
            );
          }
        }
      }
    }
  });

  it("keeps boundary labels: a focus view they don't fit in is the strip", () => {
    // A boundary name far wider than its two parts and their flow.
    const wide: Model = {
      components: [part("a", "Vault", "z"), part("b", "Signer", "z")],
      flows: [flow("ab", "a", "b", "Signed card token and its key id")],
      boundaries: [
        zone(
          "z",
          "Hardware security module cluster in the payments data centre, rack 4, row 2, cage B, second floor",
        ),
      ],
    };
    expect(fitFocus(wide, { width: 700, height: 250 }).strip).toBe(true);
    // With room for it, the boundary label is drawn and nothing is cut.
    const roomy = fitFocus(wide, { width: 1300, height: 250 });
    expect(roomy.strip).toBe(false);
    expect(roomy.layout.arrows[0]?.label).toBe(
      "Signed card token and its key id",
    );
    expect(roomy.scale * NAME_SIZE).toBeGreaterThanOrEqual(MIN_NAME_PX);
    const drawn = onScreen(roomy);
    expect(drawn.x0).toBeGreaterThanOrEqual(FOCUS_PAD - 0.01);
    expect(drawn.x1).toBeLessThanOrEqual(roomy.width - FOCUS_PAD + 0.01);
  });

  it("never shortens flow labels to fit: the strip shows instead", () => {
    const focus = focusModel(model, "c4");
    for (const width of [860, 1300]) {
      const fit = fitFocus(focus, { width, height: 250 });
      // Labels are never cut, as on the full map.
      expect(fit.layout.arrows.map(({ label }) => label)).toContain(
        "Payout instruction with bank details",
      );
      expect(fit.strip).toBe(fit.scale * NAME_SIZE < MIN_NAME_PX);
    }
  });

  it("shows the strip for a focus view too tall for the band, not a scroll", () => {
    // Too tall for a 150 px band: c2's three neighbours sit in three
    // boundaries.
    const fit = fitFocus(focusModel(model, "c2"), { width: 1400, height: 150 });
    expect(fit.strip).toBe(true);
    expect(fit.width).toBe(1400);
    expect(fit.height).toBe(150);
  });
});

const threat = (id: string, partName: string): ReviewedThreat => ({
  id,
  part: partName,
  stride: "T",
  title: `Threat ${id}`,
  attackStory: [],
  likelihood: { level: "medium", why: "" },
  impact: { level: "high", why: "" },
  severity: "High",
  source: ["s1"],
  mitigation: "",
  acceptanceCriteria: [],
  origin: "ai",
  quotes: [],
  review: {
    status: "draft",
    dismissReason: null,
    reviewedBy: null,
    reviewedAt: null,
  },
  current: true,
  story: null,
});

const saved: SavedSystemModel = {
  status: "ready",
  textHash: "h",
  message: null,
  model: { ...model, assumptions: [] },
};
const threats = [threat("t1", "Website"), threat("t5", "Admin console")];

const render = (band: boolean, picked: string | null): string =>
  renderToStaticMarkup(
    <ThreatMap
      model={saved}
      threats={threats}
      pinned={threats}
      pickedThreatId={picked}
      onPickSection={null}
      onPickThreat={() => undefined}
      aspect={band ? 3.4 : 1.6}
      band={band}
    />,
  );

/** The part names the map draws, from each box's title. */
const parts = (html: string): string[] =>
  [...html.matchAll(/<title>([^,<]+), process/g)]
    .map(([, name = ""]) => name)
    .sort();

describe("the band's focus view", () => {
  it("draws only the picked part and the parts one flow away", () => {
    // t1 sits on Website (c1), whose only flow goes to Refunds API (c2).
    const html = render(true, "t1");
    expect(parts(html)).toEqual(["Refunds API", "Website"]);
    expect(html).toContain("Map of 2 parts and 1 flows");
    expect(html).toContain("Trust boundary: Customer browser and device");
    expect(html).not.toContain("Trust boundary: Back office");
  });

  it("covers the whole map with nothing picked", () => {
    // Fitted whole to the 960 x 250 band this map's names fall under
    // 11 px, so the band is its summary: every boundary, all 6 parts.
    const html = render(true, null);
    const counts = [...html.matchAll(/(\d+) parts?, \d+ threats?/g)].map(
      ([, n = "0"]) => Number(n),
    );
    expect(counts).toHaveLength(4);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(6);
  });

  it("leaves Map only showing the whole map with a threat picked", () => {
    expect(parts(render(false, "t1"))).toHaveLength(6);
  });
});
