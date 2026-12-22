import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import type { SavedSystemModel } from "../src/extract/model";
import {
  MIN_NAME_PX,
  NAME_SIZE,
  fitBand,
  layoutToFit,
  placeThreats,
  summarizeZones,
} from "../static/map/src/map";
import {
  BandHead,
  DEFAULT_FRAME,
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

const threat = (id: string, part: string): ReviewedThreat => ({
  id,
  part,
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

const model: SavedSystemModel = {
  status: "ready",
  textHash: "h",
  message: null,
  model: {
    components: [
      {
        id: "c1",
        name: "Website",
        kind: "process",
        boundary: null,
        source: [],
      },
      {
        id: "c2",
        name: "Refunds API",
        kind: "process",
        boundary: null,
        source: [],
      },
      {
        id: "c3",
        name: "Refunds database",
        kind: "store",
        boundary: null,
        source: [],
      },
    ],
    flows: [
      {
        id: "f1",
        from: "c1",
        to: "c2",
        data: "Refund request",
        crossesBoundary: false,
        source: [],
      },
      {
        id: "f2",
        from: "c2",
        to: "c3",
        data: "Refund row",
        crossesBoundary: false,
        source: [],
      },
    ],
    boundaries: [],
    assumptions: [],
  },
};

// t1 on Website; t2 and t3 on Refunds API.
const threats = [
  threat("t1", "Website"),
  threat("t2", "Refunds API"),
  threat("t3", "Refunds API"),
];

const render = (
  band: boolean,
  pickedThreatId: string | null,
  onOpenFullMap?: () => void,
): string =>
  renderToStaticMarkup(
    <ThreatMap
      model={model}
      threats={threats}
      pinned={threats}
      pickedThreatId={pickedThreatId}
      onPickSection={null}
      onPickThreat={() => undefined}
      aspect={band ? 3.4 : 1.6}
      band={band}
      onOpenFullMap={onOpenFullMap}
    />,
  );

/** Each part's severity chip as "class | label | text", in drawing order. */
function chips(html: string): string[] {
  return [
    ...html.matchAll(
      /<g class="(part-chip[^"]*)" role="button" tabindex="0" aria-label="([^"]+)"[^>]*>(.*?)<\/g>/g,
    ),
  ].map(
    ([, classes = "", label = "", inner = ""]) =>
      `${classes} | ${label} | ${inner.replace(/<[^>]+>/g, "")}`,
  );
}

/** Each band "+N" badge as "label: text", in drawing order. */
function badges(html: string): string[] {
  return [
    ...html.matchAll(
      /<g class="more-badge" role="button" tabindex="0" aria-label="([^"]+)" data-part="[^"]+">.*?<text[^>]*>([^<]+)<\/text><\/g>/g,
    ),
  ].map(([, label, text]) => `${label ?? ""}: ${text ?? ""}`);
}

describe("fitBand", () => {
  it("draws a map smaller than the band at normal size, centered", () => {
    // 800 x 200 units would fit at 1.2x; the band stays at 1x.
    const fit = fitBand(
      { width: 800, height: 200 },
      { width: 960, height: 250 },
    );
    expect(fit.scale).toBe(1);
    expect(fit.width).toBe(960);
    expect(fit.height).toBe(250);
    // The view box is the frame's own size, the layout in its middle.
    expect(fit.box).toEqual({ x: -80, y: -25, w: 960, h: 250 });
  });

  it("fits a map wider than the band to the band's width", () => {
    const fit = fitBand(
      { width: 1000, height: 200 },
      { width: 960, height: 250 },
    );
    expect(fit.scale).toBeCloseTo(0.96);
    // The whole layout's width shows, centered top to bottom.
    expect(fit.box.x).toBe(0);
    expect(fit.box.w).toBeCloseTo(1000);
    expect(fit.box.y + fit.box.h / 2).toBeCloseTo(100);
    expect(fit.summary).toBe(false);
  });

  it("asks for the summary when fitting would shrink names under 11 px", () => {
    // Fitting 1900 units into 960 px would draw 12-unit names at about 6 px.
    const fit = fitBand(
      { width: 1900, height: 330 },
      { width: 960, height: 250 },
    );
    expect(fit.summary).toBe(true);
    // Nothing scrolls: the SVG is the frame's size.
    expect(fit.width).toBe(960);
    expect(fit.height).toBe(250);
  });

  it("switches to the summary exactly where names would go under 11 px", () => {
    // 960 px over 1047 units draws names at 11.003 px; 1048 at 10.99 px.
    const frame = { width: 960, height: 250 };
    expect(fitBand({ width: 1047, height: 100 }, frame).summary).toBe(false);
    expect(fitBand({ width: 1048, height: 100 }, frame).summary).toBe(true);
    // Height counts too: 250 px over 273 units is 10.99 px names.
    expect(fitBand({ width: 400, height: 272 }, frame).summary).toBe(false);
    expect(fitBand({ width: 400, height: 273 }, frame).summary).toBe(true);
  });

  it("fits the whole map both ways, centered, when the height is tighter", () => {
    // 250 px over 260 units: the height sets the scale, under 1.
    const fit = fitBand(
      { width: 400, height: 260 },
      { width: 960, height: 250 },
    );
    expect(fit.scale).toBeCloseTo(250 / 260);
    expect(fit.box.h).toBeCloseTo(260);
    expect(fit.box.y).toBeCloseTo(0);
    // The whole width shows, centered side to side.
    expect(fit.box.x + fit.box.w / 2).toBeCloseTo(200);
    expect(fit.summary).toBe(false);
  });

  it("draws the map only when names stay at 11 px or more, at any band width", () => {
    for (const width of [150, 320, 500, 960, 1400]) {
      const fit = fitBand({ width: 1200, height: 300 }, { width, height: 250 });
      expect(fit.summary || fit.scale * NAME_SIZE >= MIN_NAME_PX).toBe(true);
    }
  });
});

describe("the map band in Page and map", () => {
  it("draws the SVG at the fitted size, in a fit-band frame", () => {
    const html = render(true, null);
    const layout = layoutToFit(placeThreats(model.model, threats), 3.4);
    const fit = fitBand(layout, DEFAULT_FRAME);
    expect(html).toContain('class="pan-zoom fit-band"');
    expect(html).toMatch(
      new RegExp(
        `<svg class="pannable fit-width" width="${String(fit.width)}" height="${String(fit.height)}"`,
      ),
    );
  });

  it("shows only the picked part's severity chip in the band, with a neutral +N on the other parts", () => {
    const html = render(true, "t2");
    // t2 is picked; t3 shares its part and t1 sits one flow away. The
    // picked part's chip counts both of its threats, so it has no "+N".
    expect(chips(html)).toEqual([
      "part-chip picked | Refunds API: 2 threats, 2 high | 2 high",
    ]);
    expect(badges(html)).toEqual(["1 more threat on Website: +1"]);
  });

  it("names the picked part's chip by its counts, with no pin number", () => {
    const html = render(true, "t2");
    expect(html).toContain('aria-label="Refunds API: 2 threats, 2 high"');
    expect(html).not.toContain("Pin ");
    expect(html).not.toContain("map-pin");
    expect(html).not.toContain("Threat t1");
  });

  it("shows no severity chips with nothing picked, and +N on each part with threats", () => {
    const html = render(true, null);
    expect(chips(html)).toEqual([]);
    expect(badges(html)).toEqual([
      "1 threat on Website: +1",
      "2 threats on Refunds API: +2",
    ]);
  });

  it("fades no pin, and styles the +N with neutral tokens only", () => {
    expect(render(true, "t2")).not.toContain("faded");
    expect(css).not.toContain(".faded");
    const badge = rule(".map .more-badge rect");
    expect(badge).toMatch(/fill: var\(--ds-surface-raised, #ffffff\);/);
    expect(badge).toMatch(/stroke: var\(--ds-border, #091e4224\);/);
    expect(rule(".map .more-badge text")).toMatch(
      /fill: var\(--ds-text-subtle, #44546f\);/,
    );
  });

  it("makes the band about 250 px high and never scrolls it", () => {
    const frame = rule(".pan-zoom.fit-band .map-scroll");
    expect(frame).toMatch(/height: 250px;/);
    expect(frame).toMatch(/overflow: hidden;/);
    expect(DEFAULT_FRAME.height).toBe(250);
  });
});

/** Every element in a tree, with hook-free function components expanded. */
function* walk(
  node: ReactNode,
): Generator<ReactElement<Record<string, unknown>>> {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) {
      yield* walk(child);
    }
    return;
  }
  if (!isValidElement<Record<string, unknown>>(node)) {
    return;
  }
  if (typeof node.type === "function") {
    yield* walk((node.type as (p: unknown) => ReactNode)(node.props));
    return;
  }
  yield node;
  yield* walk(node.props.children as ReactNode);
}

// Ten parts in a row across three boundaries, plus one in none: fitted
// whole to the band, its names fall far under 11 px.
const bigModel: SavedSystemModel = {
  status: "ready",
  textHash: "h",
  message: null,
  model: {
    components: Array.from({ length: 11 }, (_, index) => ({
      id: `p${String(index)}`,
      name: `Service number ${String(index)}`,
      kind: "process" as const,
      boundary: index === 10 ? null : `z${String(index % 3)}`,
      source: [],
    })),
    flows: Array.from({ length: 10 }, (_, index) => ({
      id: `g${String(index)}`,
      from: `p${String(index)}`,
      to: `p${String(index + 1)}`,
      data: `Step ${String(index)}`,
      crossesBoundary: false,
      source: [],
    })),
    boundaries: [
      { id: "z0", name: "Internet", source: [] },
      { id: "z1", name: "Acme cloud", source: [] },
      { id: "z2", name: "Back office", source: [] },
      { id: "z9", name: "Empty zone", source: [] },
    ],
    assumptions: [],
  },
};
// Two on p0 (Internet), one on p1 (Acme cloud), one on p10 (no boundary).
const bigThreats = [
  threat("b1", "Service number 0"),
  threat("b2", "Service number 0"),
  threat("b3", "Service number 1"),
  threat("b4", "Service number 10"),
];

const renderBig = (
  band: boolean,
  pickedThreatId: string | null,
  onOpenFullMap?: () => void,
): string =>
  renderToStaticMarkup(
    <ThreatMap
      model={bigModel}
      threats={bigThreats}
      pinned={bigThreats}
      pickedThreatId={pickedThreatId}
      onPickSection={null}
      onPickThreat={() => undefined}
      aspect={band ? 3.4 : 1.6}
      band={band}
      onOpenFullMap={onOpenFullMap}
    />,
  );

describe("the band with nothing picked", () => {
  it("draws the whole map, fitted, with no summary when names stay at 11 px", () => {
    const html = render(true, null, () => undefined);
    expect(html).toContain("<svg");
    expect(html).not.toContain("band-summary");
    expect(html).not.toContain("Too small to read here.");
  });

  it("counts parts and threats per boundary, in model order, then no boundary", () => {
    const placement = placeThreats(bigModel.model, bigThreats);
    expect(summarizeZones(placement, bigThreats)).toEqual([
      { id: "z0", name: "Internet", parts: 4, threats: 2 },
      { id: "z1", name: "Acme cloud", parts: 3, threats: 1 },
      { id: "z2", name: "Back office", parts: 3, threats: 0 },
      { id: null, name: "No boundary", parts: 1, threats: 1 },
    ]);
  });

  it("puts a part added for a threat, or one in an unknown boundary, in no boundary", () => {
    const placement = placeThreats(
      {
        components: [
          {
            id: "a",
            name: "Website",
            kind: "process",
            boundary: "gone",
            source: [],
          },
        ],
        flows: [],
        boundaries: [],
      },
      [threat("x1", "Website"), threat("x2", "Card vault")],
    );
    expect(
      summarizeZones(placement, [
        threat("x1", "Website"),
        threat("x2", "Card vault"),
      ]),
    ).toEqual([{ id: null, name: "No boundary", parts: 2, threats: 2 }]);
  });

  it("shows a box per boundary with its counts when names would go under 11 px", () => {
    const html = renderBig(true, null, () => undefined);
    expect(html).not.toContain("<svg");
    const boxes = [
      ...html.matchAll(
        /<li class="band-zone"><span class="band-zone-name">([^<]+)<\/span><span class="band-zone-counts">([^<]+)<\/span><\/li>/g,
      ),
    ].map(([, name, counts]) => `${name ?? ""}: ${counts ?? ""}`);
    expect(boxes).toEqual([
      "Internet: 4 parts, 2 threats",
      "Acme cloud: 3 parts, 1 threat",
      "Back office: 3 parts, 0 threats",
      "No boundary: 1 part, 1 threat",
    ]);
  });

  it("puts Open full map at the top right, outside the frame, with no zoom buttons", () => {
    const html = renderBig(true, null, () => undefined);
    const head = html.indexOf('class="band-head"');
    const link = html.indexOf(">Open full map</button>");
    const frame = html.indexOf('class="map-scroll"');
    expect(head).toBeGreaterThanOrEqual(0);
    expect(link).toBeGreaterThan(head);
    expect(link).toBeLessThan(frame);
    expect(html).not.toContain('aria-label="Zoom in"');
    const row = rule(".band-head");
    expect(row).toMatch(/display: flex;/);
    expect(row).toMatch(/justify-content: space-between;/);
  });

  it("switches the review to Map only from Open full map", () => {
    const open = vi.fn();
    const button = [
      ...walk(<BandHead summary={false} onOpenFullMap={open} />),
    ].find(
      ({ props: p }) =>
        typeof p.className === "string" &&
        p.className.split(" ").includes("open-full-map"),
    );
    expect(button?.props.children).toBe("Open full map");
    (button?.props.onClick as () => void)();
    expect(open).toHaveBeenCalledTimes(1);
    // The review hands the band a switch to Map only.
    const review = readFileSync("static/map/src/Review.tsx", "utf8");
    expect(review).toMatch(
      /onOpenFullMap=\{\(\) => \{\s*setMode\("map-only"\);\s*\}\}/,
    );
  });

  it("keeps the focus view with a threat picked on a map that big", () => {
    const html = renderBig(true, "b3", () => undefined);
    expect(html).toContain("<svg");
    expect(html).not.toContain("band-summary");
  });
});

/** How many times `text` appears in `html`. */
const countOf = (html: string, text: string): number =>
  html.split(text).length - 1;

const LINK = ">Open full map</button>";

describe("the band's one Open full map link", () => {
  const open = (): void => undefined;
  const states: [string, string][] = [
    ["a threat picked (focus view)", render(true, "t2", open)],
    ["nothing picked (whole map fitted)", render(true, null, open)],
    ["nothing picked (summary)", renderBig(true, null, open)],
    ["a threat picked on a big map", renderBig(true, "b3", open)],
  ];

  it.each(states)("shows no zoom buttons with %s", (_, html) => {
    expect(html).not.toContain("map-tools");
    expect(html).not.toContain('aria-label="Zoom in"');
    expect(html).not.toContain('aria-label="Zoom out"');
    expect(html).not.toContain(">Fit</button>");
  });

  it.each(states)("shows exactly one Open full map with %s", (_, html) => {
    expect(countOf(html, LINK)).toBe(1);
  });

  it.each(states)(
    "puts the link in the head, before and outside the drawing frame, with %s",
    (_, html) => {
      const head = html.indexOf('<div class="band-head">');
      const link = html.indexOf(LINK);
      const frame = html.indexOf('<div class="map-scroll">');
      expect(head).toBeGreaterThanOrEqual(0);
      expect(link).toBeGreaterThan(head);
      expect(frame).toBeGreaterThan(link);
      // The head closes before the frame opens: the link is not inside it.
      expect(html.slice(link, frame)).toMatch(/<\/div>$/);
    },
  );

  it("sits at the right of a row above the frame, not over the drawing", () => {
    const row = rule(".band-head");
    expect(row).toMatch(/display: flex;/);
    expect(row).not.toMatch(/position: absolute;/);
    expect(rule(".band-head .open-full-map")).toMatch(/margin-left: auto;/);
  });

  it("drops the band's drag, so nothing moves the view with no Fit to undo it", () => {
    expect(render(true, "t2", open)).not.toContain("Drag to pan.");
    expect(render(true, null, open)).not.toContain("Drag to pan.");
    expect(
      rule(
        ".pan-zoom.fit-band .pannable,\n.pan-zoom.fit-band .pannable:active",
      ),
    ).toMatch(/touch-action: auto;/);
  });

  it("keeps zoom in, zoom out, Fit and drag in Map only, with no Open full map", () => {
    const html = render(false, "t2", open);
    const tools =
      /<div class="map-tools" role="toolbar" aria-label="Map view">(.*?)<\/div>/.exec(
        html,
      )?.[1];
    const names = [
      ...(tools ?? "").matchAll(
        /<button[^>]*?(?:aria-label="([^"]+)")?>([^<]*)</g,
      ),
    ].map(([, label, text]) => label ?? text);
    expect(names).toEqual(["Zoom in", "Zoom out", "Fit"]);
    expect(html).toContain("Drag to pan.");
    expect(html).not.toContain("Open full map");
    expect(html).not.toContain("band-head");
  });
});

describe("Map only", () => {
  it("keeps its full size and behavior: no band fit, no fading", () => {
    const html = render(false, "t2");
    // Every part's chip, and no band "+N".
    expect(chips(html)).toEqual([
      "part-chip | Website: 1 threat, 1 high | 1 high",
      "part-chip picked | Refunds API: 2 threats, 2 high | 2 high",
    ]);
    expect(html).not.toContain("more-badge");
    expect(html).toContain('class="pan-zoom"');
    expect(html).not.toContain("fit-band");
    expect(html).toContain('<svg class="pannable" viewBox=');
    expect(html).not.toContain("faded");
    // However big the map, Map only draws it whole, never a summary.
    expect(renderBig(false, null)).not.toContain("band-summary");
    expect(rule(".mode-map-only .map-band .pannable")).toMatch(
      /height: calc\(100vh - 56px - 60px - 24px\);/,
    );
  });
});

describe("the band follows the Show filter", () => {
  // `pinned` is the list the review shows: what the Show filter allows.
  const renderShown = (
    shown: readonly ReviewedThreat[],
    pickedThreatId: string | null,
    big = false,
  ): string =>
    renderToStaticMarkup(
      <ThreatMap
        model={big ? bigModel : model}
        threats={big ? bigThreats : threats}
        pinned={shown}
        pickedThreatId={pickedThreatId}
        onPickSection={null}
        onPickThreat={() => undefined}
        aspect={3.4}
        band
        onOpenFullMap={() => undefined}
      />,
    );
  const [t1, t2, t3] = threats as [
    ReviewedThreat,
    ReviewedThreat,
    ReviewedThreat,
  ];

  it("counts only shown threats in +N, and hides +N when none are shown", () => {
    // t2 is picked; the filter hides t1 and t3.
    expect(badges(renderShown([t2], "t2"))).toEqual([]);
    // The filter hides t3 only: Refunds API has no other shown threat.
    expect(badges(renderShown([t1, t2], "t2"))).toEqual([
      "1 more threat on Website: +1",
    ]);
  });

  it("counts only shown threats in +N with nothing picked", () => {
    expect(badges(renderShown([t1, t3], null))).toEqual([
      "1 threat on Website: +1",
      "1 threat on Refunds API: +1",
    ]);
    expect(badges(renderShown([], null))).toEqual([]);
  });

  it("counts only shown threats in the boundary summary", () => {
    const [b1, , , b4] = bigThreats as [
      ReviewedThreat,
      ReviewedThreat,
      ReviewedThreat,
      ReviewedThreat,
    ];
    const html = renderShown([b1, b4], null, true);
    const boxes = [
      ...html.matchAll(
        /<span class="band-zone-name">([^<]+)<\/span><span class="band-zone-counts">([^<]+)<\/span>/g,
      ),
    ].map(([, name, counts]) => `${name ?? ""}: ${counts ?? ""}`);
    expect(boxes).toEqual([
      "Internet: 4 parts, 1 threat",
      "Acme cloud: 3 parts, 0 threats",
      "Back office: 3 parts, 0 threats",
      "No boundary: 1 part, 1 threat",
    ]);
  });

  it("gives the text summary the same filtered counts, from the list's own filter", () => {
    const source = readFileSync("static/map/src/ThreatMap.tsx", "utf8");
    // One count for the boxes and the text summary, from the shown list.
    expect(source).toMatch(/summarizeZones\(placement, pinned\)/);
    expect(source).not.toMatch(/summarizeZones\(placement, threats\)/);
    expect(source.match(/<BandSummary zones=\{zones\}/g)).toHaveLength(2);
    // The filter is the list's, not a copy: the review hands its shown list.
    expect(source).not.toMatch(/passesFilter|matchesStatus/);
    const review = readFileSync("static/map/src/Review.tsx", "utf8");
    expect(review).toMatch(
      /const shown = ordered\.filter\([\s\S]*?passesFilter\(/,
    );
    expect(review).toMatch(/<ThreatMap[\s\S]*?pinned=\{shown\}/);
  });
});
