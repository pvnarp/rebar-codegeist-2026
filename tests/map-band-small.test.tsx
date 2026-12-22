import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import type {
  Component,
  Flow,
  SavedSystemModel,
  SystemModel,
} from "../src/extract/model";
import {
  BAND_MAX_SCALE,
  drawnBounds,
  fitBand,
  fitFocus,
  focusModel,
  layoutToFit,
  MIN_NAME_PX,
  NAME_SIZE,
} from "../static/map/src/map";
import { DEFAULT_FRAME, ThreatMap } from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

const part = (id: string, name: string): Component => ({
  id,
  name,
  kind: "process",
  boundary: null,
  source: [],
});
const flow = (id: string, from: string, to: string): Flow => ({
  id,
  from,
  to,
  data: "Refund request",
  crossesBoundary: false,
  source: [],
});

type Model = Pick<SystemModel, "components" | "flows" | "boundaries">;

const one: Model = {
  components: [part("c1", "Refunds API")],
  flows: [],
  boundaries: [],
};
const two: Model = {
  components: [part("c1", "Website"), part("c2", "Refunds API")],
  flows: [flow("f1", "c1", "c2")],
  boundaries: [],
};
const three: Model = {
  components: [...two.components, part("c3", "Refunds database")],
  flows: [...two.flows, flow("f2", "c2", "c3")],
  boundaries: [],
};
const four: Model = {
  components: [...three.components, part("c4", "Audit log")],
  flows: [...three.flows, flow("f3", "c2", "c4")],
  boundaries: [],
};

const frame = { width: 960, height: 250 };

describe("fitBand on a map smaller than the band", () => {
  for (const [w, h] of [
    [300, 100],
    [120, 60],
    [800, 200],
  ] as const) {
    it(`draws ${String(w)} x ${String(h)} units at normal size, centered, not fitted large`, () => {
      // Every one of these would fit larger than 1x; the band stays at 1x.
      const fit = fitBand({ width: w, height: h }, frame);
      expect(fit.scale).toBe(1);
      expect(fit.width).toBe(960);
      expect(fit.height).toBe(250);
      expect(fit.box.w).toBe(960);
      expect(fit.box.h).toBe(250);
      // The layout's middle is the band's middle.
      expect(fit.box.x + fit.box.w / 2).toBeCloseTo(w / 2);
      expect(fit.box.y + fit.box.h / 2).toBeCloseTo(h / 2);
      expect(fit.summary).toBe(false);
    });
  }

  it("still fits a map down when it is wider than the band", () => {
    const fit = fitBand({ width: 1000, height: 100 }, frame);
    expect(fit.scale).toBeCloseTo(0.96);
    expect(fit.box.x).toBe(0);
    expect(fit.box.w).toBeCloseTo(1000);
  });

  it("never draws over BAND_MAX_SCALE (1) for any map size or band width", () => {
    expect(BAND_MAX_SCALE).toBe(1);
    for (const width of [500, 960, 1400]) {
      for (const [mw, mh] of [
        [50, 20],
        [300, 100],
        [900, 240],
        [1200, 300],
      ] as const) {
        const fit = fitBand({ width: mw, height: mh }, { width, height: 250 });
        expect(fit.scale).toBeLessThanOrEqual(1);
        expect(fit.summary || fit.scale * NAME_SIZE >= MIN_NAME_PX).toBe(true);
      }
    }
  });
});

describe("fitFocus at any number of parts", () => {
  for (const [name, focus] of [
    ["one part", one],
    ["two parts", two],
    ["three parts", three],
    ["four parts", four],
  ] as const) {
    it(`draws ${name} at normal size, centered in the band`, () => {
      for (const size of [
        { width: 960, height: 250 },
        { width: 1400, height: 250 },
      ]) {
        const fit = fitFocus(focus, size);
        expect(fit.scale).toBeLessThanOrEqual(1);
        expect(fit.strip).toBe(false);
        expect(fit.width).toBe(size.width);
        expect(fit.height).toBe(size.height);
        const bounds = drawnBounds(fit.layout);
        expect(fit.box.x + fit.box.w / 2).toBeCloseTo(bounds.x + bounds.w / 2);
        expect(fit.box.y + fit.box.h / 2).toBeCloseTo(bounds.y + bounds.h / 2);
      }
    });
  }

  it("draws a three-part focus at exactly normal size where it fits", () => {
    // It would fit larger in 1400 x 250; it stays at 1x, not over.
    const fit = fitFocus(three, { width: 1400, height: 250 });
    expect(fit.scale).toBe(1);
    expect(fit.width).toBe(1400);
    expect(fit.height).toBe(250);
  });

  it("goes under 1 to fit, and shows the strip under the 11 px name floor", () => {
    const fit = fitFocus(four, { width: 500, height: 250 });
    expect(fit.scale).toBeLessThan(1);
    expect(fit.scale * NAME_SIZE).toBeLessThan(MIN_NAME_PX);
    expect(fit.strip).toBe(true);
  });

  it("caps a two-part focus cut from a larger map", () => {
    const focus = focusModel(
      { ...three, flows: [flow("f1", "c1", "c2")] },
      "c1",
    );
    expect(focus.components).toHaveLength(2);
    expect(
      fitFocus(focus, { width: 1400, height: 250 }).scale,
    ).toBeLessThanOrEqual(1);
  });
});

const threat = (id: string, on: string): ReviewedThreat => ({
  id,
  part: on,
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

const saved = (model: Model): SavedSystemModel => ({
  status: "ready",
  textHash: "h",
  message: null,
  model: { ...model, assumptions: [] },
});
const threats = [threat("t1", "Refunds API")];

/** The band's drawing view box, as [x, y, w, h]. */
function viewBox(pickedThreatId: string | null, model: Model = two): number[] {
  const html = renderToStaticMarkup(
    <ThreatMap
      model={saved(model)}
      threats={threats}
      pinned={threats}
      pickedThreatId={pickedThreatId}
      onPickSection={null}
      onPickThreat={() => undefined}
      aspect={3.4}
      band
    />,
  );
  const match = /<svg class="pannable[^"]*"[^>]*viewBox="([^"]+)"/.exec(html);
  expect(match).not.toBeNull();
  return (match?.[1] ?? "").split(" ").map(Number);
}

describe("the map band on a two-part map", () => {
  it("draws the whole map at normal size with nothing picked", () => {
    const [x = 0, , w = 0] = viewBox(null);
    const layout = layoutToFit(two, 3.4);
    // At 1x the view box is the frame's own size in drawing units.
    expect(w).toBeCloseTo(DEFAULT_FRAME.width);
    expect(x + w / 2).toBeCloseTo(layout.width / 2);
  });

  it("draws the focus view at normal size with a threat picked", () => {
    const [, , w = 0, h = 0] = viewBox("t1");
    expect(w).toBeGreaterThanOrEqual(DEFAULT_FRAME.width - 0.001);
    expect(h).toBeGreaterThanOrEqual(DEFAULT_FRAME.height - 0.001);
  });
});

describe("the map band on a three-part map", () => {
  // At 1x the view box is the frame's own size in drawing units; larger
  // than 1x it would be smaller than the frame.
  it("draws the whole map no larger than normal with nothing picked", () => {
    const [x = 0, , w = 0, h = 0] = viewBox(null, three);
    const layout = layoutToFit(three, 3.4);
    expect(w).toBeGreaterThanOrEqual(DEFAULT_FRAME.width - 0.001);
    expect(h).toBeGreaterThanOrEqual(DEFAULT_FRAME.height - 0.001);
    expect(x + w / 2).toBeCloseTo(layout.width / 2);
  });

  it("draws the focus view no larger than normal with a threat picked", () => {
    const [, , w = 0, h = 0] = viewBox("t1", three);
    expect(w).toBeGreaterThanOrEqual(DEFAULT_FRAME.width - 0.001);
    expect(h).toBeGreaterThanOrEqual(DEFAULT_FRAME.height - 0.001);
  });
});
