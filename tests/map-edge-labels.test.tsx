// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EP_MODEL, EP_THREATS } from "../scripts/screenshots/event-pipeline";
import {
  fitFocus,
  focusModel,
  labelBounds,
  layoutToFit,
  placeThreats,
  shownLabels,
  type Bounds,
  type MapArrow,
  type MapBox,
  type MapLayout,
} from "../static/map/src/map";
import { ThreatMap } from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const WIDTHS = [1440, 1024, 800, 600];
const HEIGHT = 250;
/** How far a pin or "+N" reaches above and right of its box's corner. */
const REACH = 13;
/** One flow label character, as map.ts estimates it. */
const CHAR = 6.5;

const ready = EP_MODEL.status === "ready" ? EP_MODEL.model : null;
const placement = placeThreats(ready, EP_THREATS);
const numberOf = new Map(EP_THREATS.map(({ id }, index) => [id, index + 1]));

const meets = (a: Bounds, b: Bounds): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const boxWithPins = (box: MapBox): Bounds => ({
  x: box.x,
  y: box.y - REACH,
  w: box.width + REACH,
  h: box.height + REACH,
});

/** Whether a flow line runs through a box: checked by walking each
 * segment in quarter-unit steps (not the clipping map.ts uses). */
function lineHits(points: MapArrow["points"], b: Bounds): boolean {
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i - 1];
    const q = points[i];
    if (p === undefined || q === undefined) {
      continue;
    }
    const steps = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) * 4));
    for (let s = 0; s <= steps; s += 1) {
      const x = p.x + ((q.x - p.x) * s) / steps;
      const y = p.y + ((q.y - p.y) * s) / steps;
      if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) {
        return true;
      }
    }
  }
  return false;
}

/** Every rule a shown label keeps, as test failures named by `at`. */
function expectClear(layout: MapLayout, at: string): number {
  const shown = shownLabels(layout);
  const labels = layout.arrows
    .filter(({ id }) => shown.has(id))
    .map((arrow) => ({ arrow, box: labelBounds(arrow) }));
  labels.forEach(({ arrow, box }, index) => {
    const what = `${at}: "${arrow.label}"`;
    for (const other of labels.slice(index + 1)) {
      expect(meets(box, other.box), `${what} vs "${other.arrow.label}"`).toBe(
        false,
      );
    }
    for (const part of layout.boxes) {
      expect(meets(box, boxWithPins(part)), `${what} vs ${part.name}`).toBe(
        false,
      );
    }
    for (const line of layout.arrows) {
      expect(lineHits(line.points, box), `${what} vs line ${line.id}`).toBe(
        false,
      );
    }
  });
  return labels.length;
}

describe("shownLabels", () => {
  const arrow = (
    id: string,
    label: string,
    at: { x: number; y: number },
    points: MapArrow["points"] = [],
  ): MapArrow => ({
    id,
    from: "a",
    to: "b",
    data: label,
    label,
    crossesBoundary: false,
    points,
    labelAt: at,
  });
  const box = (x: number, y: number): MapBox => ({
    id: `box-${String(x)}`,
    name: "Part",
    lines: ["Part"],
    kind: "process",
    x,
    y,
    width: 120,
    height: 48,
  });

  it("shows a label that touches nothing", () => {
    const layout = {
      boxes: [box(0, 0)],
      zones: [],
      arrows: [arrow("f1", "Raw event", { x: 300, y: 100 })],
    };
    expect([...shownLabels(layout)]).toEqual(["f1"]);
  });

  it("hides a label over a part box", () => {
    const layout = {
      boxes: [box(260, 70)],
      zones: [],
      arrows: [arrow("f1", "Raw event", { x: 300, y: 100 })],
    };
    expect(shownLabels(layout).size).toBe(0);
  });

  it("hides a label over a pin or +N above a box's top right", () => {
    // The label sits just above the box, where its pins and +N are drawn.
    const layout = {
      boxes: [box(260, 98)],
      zones: [],
      arrows: [arrow("f1", "Raw event", { x: 300, y: 100 })],
    };
    expect(shownLabels(layout).size).toBe(0);
  });

  it("hides the second of two labels that overlap, and keeps the first", () => {
    const layout = {
      boxes: [],
      zones: [],
      arrows: [
        arrow("f1", "Raw event", { x: 300, y: 100 }),
        arrow("f2", "Raw event again", { x: 320, y: 104 }),
      ],
    };
    expect([...shownLabels(layout)]).toEqual(["f1"]);
  });

  it("hides a label a flow line runs through, its own included", () => {
    const layout = {
      boxes: [],
      zones: [],
      arrows: [
        // A line straight down through its own label (a top to bottom map).
        arrow("f1", "Raw event", { x: 300, y: 100 }, [
          { x: 300, y: 0 },
          { x: 300, y: 200 },
        ]),
        // A line along the label's own baseline, 6 below it, is clear.
        arrow("f2", "SQL insert", { x: 600, y: 100 }, [
          { x: 500, y: 100 },
          { x: 700, y: 100 },
        ]),
      ],
    };
    expect([...shownLabels(layout)]).toEqual(["f2"]);
  });

  it("hides a label over a trust boundary's name", () => {
    const layout = {
      boxes: [],
      zones: [
        {
          id: "z",
          name: "Event pipeline",
          x: 280,
          y: 76,
          width: 400,
          height: 200,
        },
      ],
      arrows: [arrow("f1", "Raw event", { x: 300, y: 100 })],
    };
    expect(shownLabels(layout).size).toBe(0);
  });
});

describe("flow labels on the Event pipeline sample never overlap", () => {
  for (const width of WIDTHS) {
    it(`at ${String(width)} px wide, for every threat's focus view and the whole map`, () => {
      let shown = 0;
      for (const threat of EP_THREATS) {
        const node = placement.nodeOf.get(threat.id) ?? "";
        const fit = fitFocus(focusModel(placement, node), {
          width,
          height: HEIGHT,
        });
        shown += expectClear(
          fit.layout,
          `#${String(numberOf.get(threat.id))} ${threat.id} at ${String(width)}`,
        );
      }
      shown += expectClear(
        layoutToFit(placement, width / HEIGHT),
        `whole map at ${String(width)}`,
      );
      // Hiding every label would pass the rules above; it must not.
      expect(shown).toBeGreaterThan(0);
    });
  }
});

let host: HTMLDivElement;
let root: Root;
let width = 0;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly report: () => void) {}
      observe(): void {
        this.report();
      }
      disconnect(): void {
        return undefined;
      }
    },
  );
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => width,
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains("band-text") ? 40 : HEIGHT;
    },
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
});

const mount = (picked: string | null, band = true, aspect = 3.4): void => {
  act(() => {
    root.render(
      <ThreatMap
        model={EP_MODEL}
        threats={EP_THREATS}
        pinned={EP_THREATS}
        pickedThreatId={picked}
        onPickSection={null}
        onPickThreat={() => undefined}
        aspect={aspect}
        band={band}
      />,
    );
  });
};

const num = (element: Element, name: string): number =>
  Number(element.getAttribute(name) ?? "NaN");

/** A drawn shape's box in drawing units: a rect, or a circle. */
function shapeBox(shape: Element): Bounds {
  if (shape.tagName === "circle") {
    const r = num(shape, "r");
    return {
      x: num(shape, "cx") - r,
      y: num(shape, "cy") - r,
      w: 2 * r,
      h: 2 * r,
    };
  }
  return {
    x: num(shape, "x"),
    y: num(shape, "y"),
    w: num(shape, "width"),
    h: num(shape, "height"),
  };
}

/** A drawn label's box from its text element: centered on x, baseline y. */
function textBox(text: Element): Bounds {
  const w = text.textContent.length * CHAR;
  return { x: num(text, "x") - w / 2, y: num(text, "y") - 12, w, h: 16 };
}

describe("the band's drawn flow labels (Event pipeline sample)", () => {
  for (const w of WIDTHS) {
    it(`at ${String(w)} px wide, no visible label overlaps another, a box, a severity chip, a +N or a flow line`, () => {
      width = w;
      let seen = 0;
      for (const threat of [...EP_THREATS.map(({ id }) => id), null]) {
        mount(threat);
        const svg = host.querySelector("svg");
        if (svg === null) {
          continue;
        }
        const at = `${threat ?? "nothing picked"} at ${String(w)}`;
        const labels = [
          ...svg.querySelectorAll(".flow > text.flow-label:not(.label-hidden)"),
        ];
        const shapes = [
          ...svg.querySelectorAll(
            ".node > rect, .part-chip > rect, .more-badge > rect",
          ),
        ];
        // Each flow line's points, from its drawn path ("M x,y L x,y ...").
        const lines = [
          ...svg.querySelectorAll(".flow > path:not(.flow-hit)"),
        ].map((path) =>
          [
            ...(path.getAttribute("d") ?? "").matchAll(
              /(-?[\d.]+),(-?[\d.]+)/g,
            ),
          ].map(([, x, y]) => ({ x: Number(x), y: Number(y) })),
        );
        expect(lines.length, at).toBeGreaterThan(0);
        seen += labels.length;
        labels.forEach((label, index) => {
          const box = textBox(label);
          for (const other of labels.slice(index + 1)) {
            expect(
              meets(box, textBox(other)),
              `${at}: ${label.textContent} vs ${other.textContent}`,
            ).toBe(false);
          }
          for (const shape of shapes) {
            expect(
              meets(box, shapeBox(shape)),
              `${at}: ${label.textContent} vs ${shape.parentElement?.getAttribute("class") ?? ""}`,
            ).toBe(false);
          }
          lines.forEach((points, line) => {
            expect(
              lineHits(points, box),
              `${at}: ${label.textContent} vs line ${String(line)}`,
            ).toBe(false);
          });
        });
      }
      expect(seen, `labels drawn at ${String(w)}`).toBeGreaterThan(0);
    });
  }
});

describe("a hidden flow label shows on hover and keyboard focus", () => {
  // Enricher's focus view at 1440: "Event with geo and device" would sit
  // on another label, so it is hidden.
  const flow = (): SVGGElement | null =>
    host.querySelector<SVGGElement>('.flow[data-flow="f6"]');

  it("makes the flow a named keyboard stop and keeps its label for screen readers", () => {
    width = 1440;
    mount("ep-silent-drop");
    const edge = flow();
    expect(edge).not.toBeNull();
    expect(edge?.getAttribute("tabindex")).toBe("0");
    expect(edge?.getAttribute("role")).toBe("group");
    expect(edge?.getAttribute("aria-label")).toBe(
      "Flow: Enricher to Clean-events topic: Event with geo and device",
    );
    const label = edge?.querySelector("text.flow-label");
    expect(label?.classList.contains("label-hidden")).toBe(true);
    expect(label?.textContent).toBe("Event with geo and device");
    expect(label?.getAttribute("aria-hidden")).toBeNull();
    expect(host.querySelector(".flow-tip")).toBeNull();
  });

  it("leaves a flow whose label shows out of the tab order", () => {
    width = 1440;
    mount("ep-silent-drop");
    const plain = host.querySelector('.flow[data-flow="f5"]');
    expect(plain?.querySelector("text.flow-label.label-hidden")).toBeNull();
    expect(plain?.getAttribute("tabindex")).toBeNull();
    expect(plain?.getAttribute("aria-label")).toBe(
      "Flow: Raw-events topic to Enricher: Raw event",
    );
  });

  it("shows the label on top while the flow is hovered", () => {
    width = 1440;
    mount("ep-silent-drop");
    const edge = flow();
    act(() => {
      edge?.dispatchEvent(
        new MouseEvent("mouseover", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
    });
    const tip = host.querySelector(".flow-tip");
    expect(tip?.textContent).toBe("Event with geo and device");
    expect(tip?.getAttribute("aria-hidden")).toBe("true");
    // Drawn last, over the boxes, at the label's own spot.
    expect(tip?.parentElement?.lastElementChild).toBe(tip);
    const label = edge?.querySelector("text.flow-label");
    expect(tip?.getAttribute("x")).toBe(label?.getAttribute("x"));
    expect(tip?.getAttribute("y")).toBe(label?.getAttribute("y"));
    act(() => {
      edge?.dispatchEvent(
        new MouseEvent("mouseout", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
    });
    expect(host.querySelector(".flow-tip")).toBeNull();
  });

  it("shows the label on top while the flow has keyboard focus", () => {
    width = 1440;
    mount("ep-silent-drop");
    act(() => {
      flow()?.focus();
    });
    expect(host.querySelector(".flow-tip")?.textContent).toBe(
      "Event with geo and device",
    );
    act(() => {
      flow()?.blur();
    });
    expect(host.querySelector(".flow-tip")).toBeNull();
  });

  it("applies the rule on Map only too: a top to bottom map hides labels its lines cross", () => {
    width = 1440;
    mount(null, false, 1.2);
    const hidden = host.querySelectorAll(".flow.label-off[tabindex='0']");
    expect(hidden.length).toBeGreaterThan(0);
  });
});

describe("hidden flow label styles", () => {
  const css = readFileSync("static/map/src/styles.css", "utf8");

  it("makes a hidden label see-through, not removed, so screen readers keep it", () => {
    const rule = /\.flow text\.label-hidden \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/opacity: 0;/);
    expect(rule).not.toMatch(/display|visibility/);
  });

  it("rings a focused flow in the focus color", () => {
    const rule =
      /\.map \.flow:focus-visible path:not\(\.flow-hit\) \{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";
    expect(rule).toMatch(/stroke: var\(--ds-border-focused/);
  });

  it("lets the pointer through the shown label so hovering doesn't flicker", () => {
    const rule = /\.map \.flow-tip \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/pointer-events: none;/);
  });
});
