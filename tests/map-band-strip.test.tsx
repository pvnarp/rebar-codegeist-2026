import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import type { Component, Flow, SavedSystemModel } from "../src/extract/model";
import { STRIP_MAX, flowStrip } from "../static/map/src/map";
import {
  BandSummary,
  FlowStripView,
  ThreatMap,
} from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

const css = readFileSync("static/map/src/styles.css", "utf8");

/** The declarations of the first rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  const open = css.indexOf("{", at);
  return css.slice(open + 1, css.indexOf("}", open));
}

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
  data: "data",
  crossesBoundary: false,
  source: [],
});

// c2 gets from c1 and c5, sends to c3 and c4; c4 also sends back to c2.
// c6 is two flows away.
const model = {
  components: [
    part("c1", "Website"),
    part("c2", "Refunds API"),
    part("c3", "Refunds database with a very long name that must not be cut"),
    part("c4", "Payment provider"),
    part("c5", "Admin console"),
    part("c6", "Card vault"),
  ],
  flows: [
    flow("f1", "c1", "c2"),
    flow("f2", "c2", "c3"),
    flow("f3", "c2", "c4"),
    flow("f4", "c5", "c2"),
    flow("f5", "c4", "c6"),
    flow("f6", "c4", "c2"),
  ],
};

describe("flowStrip", () => {
  it("switches the band to text under 600 px wide", () => {
    expect(STRIP_MAX).toBe(600);
  });

  it("lists upstream parts, two-way parts once, the picked part and downstream parts, in model order", () => {
    expect(flowStrip(model, "c2")).toEqual({
      upstream: ["Website", "Admin console"],
      twoWay: ["Payment provider"],
      picked: "Refunds API",
      downstream: [
        "Refunds database with a very long name that must not be cut",
      ],
    });
  });

  it("leaves out parts two flows away", () => {
    const strip = flowStrip(model, "c2");
    expect([...strip.upstream, ...strip.downstream]).not.toContain(
      "Card vault",
    );
  });

  it("gives a part with no flows empty sides", () => {
    expect(
      flowStrip({ components: [part("x", "Loner")], flows: [] }, "x"),
    ).toEqual({ upstream: [], twoWay: [], picked: "Loner", downstream: [] });
  });
});

describe("the flow strip", () => {
  it("joins upstream, the picked part in bold and downstream with arrows", () => {
    const html = renderToStaticMarkup(
      <FlowStripView strip={flowStrip(model, "c2")} />,
    );
    const text = html.replace(/<[^>]+>/g, "");
    expect(text).toBe(
      "Website, Admin console → · Payment provider ↔ Refunds API → Refunds database with a very long name that must not be cut",
    );
    expect(html).toContain(
      '<strong class="flow-strip-picked">Refunds API</strong>',
    );
  });

  it("keeps a screen reader name for the strip and each arrow", () => {
    const html = renderToStaticMarkup(
      <FlowStripView strip={flowStrip(model, "c2")} />,
    );
    expect(html).toContain(
      'role="group" aria-label="Refunds API and the parts one flow away"',
    );
    expect(
      html.split('role="img" aria-label="flows to">→</span>').length - 1,
    ).toBe(2);
  });

  it("draws no arrow on a side with no parts", () => {
    const html = renderToStaticMarkup(
      <FlowStripView
        strip={{ upstream: [], picked: "Website", downstream: ["API"] }}
      />,
    );
    expect(html.replace(/<[^>]+>/g, "")).toBe("Website → API");
    const alone = renderToStaticMarkup(
      <FlowStripView
        strip={{ upstream: [], picked: "Loner", downstream: [] }}
      />,
    );
    expect(alone).not.toContain("flow-strip-arrow");
    expect(alone.replace(/<[^>]+>/g, "")).toBe("Loner");
  });

  it("wraps, never cuts, and keeps names at 11 px or more", () => {
    const strip = rule(".flow-strip");
    expect(strip).toMatch(/overflow-wrap: anywhere;/);
    expect(strip).not.toMatch(/white-space: nowrap|text-overflow|overflow:/);
    expect(strip).toMatch(
      /font: var\(--ds-font-body, 400 14px\/20px sans-serif\);/,
    );
    // The text frame grows with its lines: no fixed height, no scroll.
    const frame = rule(".pan-zoom.fit-band .map-scroll.band-text");
    expect(frame).toMatch(/height: auto;/);
    expect(frame).toMatch(/overflow: visible;/);
  });

  it("uses only design tokens for color, type and space", () => {
    for (const selector of [
      ".flow-strip",
      ".flow-strip-picked",
      ".flow-strip-arrow",
      ".band-summary.band-summary-text",
      ".band-summary-text .band-zone",
      ".band-summary-text .band-zone-counts",
    ]) {
      for (const [, prop = "", value = ""] of rule(selector).matchAll(
        /([a-z-]+): ([^;]+);/g,
      )) {
        if (/color|font|padding|background|border/.test(prop)) {
          expect(
            value.startsWith("var(--ds-") || /^(0|none)$/.test(value),
            `${selector} ${prop}: ${value}`,
          ).toBe(true);
        }
      }
    }
  });
});

describe("the boundary summary as text", () => {
  it("shows one line per boundary: name, part count, threat count", () => {
    const html = renderToStaticMarkup(
      <BandSummary
        text
        zones={[
          { id: "b1", name: "Internet", parts: 2, threats: 1 },
          { id: null, name: "No boundary", parts: 1, threats: 0 },
        ]}
      />,
    );
    expect(html).toContain(
      '<ul class="band-summary band-summary-text" aria-label="Map summary by trust boundary">',
    );
    const lines = [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(
      ([, line = ""]) => line.replace(/<[^>]+>/g, ""),
    );
    expect(lines).toEqual([
      "Internet: 2 parts, 1 threat",
      "No boundary: 1 part, 0 threats",
    ]);
  });

  it("draws no boxes", () => {
    const zone = rule(".band-summary-text .band-zone");
    expect(zone).toMatch(/border: none;/);
    expect(zone).toMatch(/display: block;/);
  });
});

describe("the band's switch to text", () => {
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
    model: { ...model, boundaries: [], assumptions: [] },
  };
  const threats = [threat("t1", "Refunds API")];
  const render = (band: boolean): string =>
    renderToStaticMarkup(
      <ThreatMap
        model={saved}
        threats={threats}
        pinned={threats}
        pickedThreatId="t1"
        onPickSection={null}
        onPickThreat={() => undefined}
        aspect={3.4}
        band={band}
        onOpenFullMap={() => undefined}
      />,
    );

  it("switches on the measured frame width, in the same frame", () => {
    const source = readFileSync("static/map/src/ThreatMap.tsx", "utf8");
    expect(source).toMatch(/frame\.width < STRIP_MAX/);
    expect(source).toMatch(
      /className=\{narrowed \? "map-scroll band-text" : "map-scroll"\}\s*ref=\{frameRef\}/,
    );
  });

  it("keeps the drawing on a wide band and in Map only", () => {
    // Before the frame is measured the band is 960 wide (DEFAULT_FRAME).
    for (const html of [render(true), render(false)]) {
      expect(html).toContain("<svg");
      expect(html).not.toContain("flow-strip");
      expect(html).not.toContain("band-text");
    }
  });
});
