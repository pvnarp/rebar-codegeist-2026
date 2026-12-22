// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EP_MODEL, EP_THREATS } from "../scripts/screenshots/event-pipeline";
import { MIN_NAME_PX, NAME_SIZE } from "../static/map/src/map";
import { ThreatMap } from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** The band's padding the focus set keeps from every edge, in px. */
const PAD = 16;
const HEIGHT = 250;
/** A frame holding text (band-text, height: auto) is only as tall as its
 * lines, as in a browser. */
const TEXT_HEIGHT = 40;
const WIDTHS = [1440, 1024, 800, 600];

const numberOf = new Map(EP_THREATS.map(({ id }, index) => [id, index + 1]));

let host: HTMLDivElement;
let root: Root;
let width = 0;

beforeEach(() => {
  // The band's frame measures `width` x 250 at once, or `width` x 40
  // while it holds the strip's text.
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
      return this.classList.contains("band-text") ? TEXT_HEIGHT : HEIGHT;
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

const mount = (picked: string): void => {
  act(() => {
    root.render(
      <ThreatMap
        model={EP_MODEL}
        threats={EP_THREATS}
        pinned={EP_THREATS}
        pickedThreatId={picked}
        onPickSection={null}
        onPickThreat={() => undefined}
        aspect={3.4}
        band
      />,
    );
  });
};

const num = (element: Element, name: string): number =>
  Number(element.getAttribute(name) ?? "NaN");

/** A drawn shape's box in drawing units: a rect, or a circle. */
function unitBox(shape: Element): [number, number, number, number] {
  if (shape.tagName === "circle") {
    const r = num(shape, "r");
    return [num(shape, "cx") - r, num(shape, "cy") - r, 2 * r, 2 * r];
  }
  return [
    num(shape, "x"),
    num(shape, "y"),
    num(shape, "width"),
    num(shape, "height"),
  ];
}

/** Every box of the focus set: parts, boundaries, the picked part's
 * severity chip with its ring, and "+N". */
const SHAPES = [
  ".node > rect",
  ".zone > rect",
  ".part-chip > rect",
  ".more-badge > rect",
].join(", ");

describe("the band never crops the focus set (Event pipeline sample)", () => {
  for (const w of WIDTHS) {
    it(`at ${String(w)} px wide, every threat's focus set fits with ${String(PAD)} px padding, or the strip shows`, () => {
      width = w;
      let drawn = 0;
      for (const threat of EP_THREATS) {
        mount(threat.id);
        const at = `#${String(numberOf.get(threat.id))} ${threat.id} at ${String(w)}`;
        if (host.querySelector(".flow-strip") !== null) {
          // The strip in place of the drawing: no SVG behind it.
          expect(host.querySelector("svg"), at).toBeNull();
          continue;
        }
        drawn += 1;
        const svg = host.querySelector("svg");
        expect(svg, at).not.toBeNull();
        if (svg === null) {
          continue;
        }
        // The SVG is the band's size: nothing scrolls or spills.
        expect(num(svg, "width"), at).toBe(w);
        expect(num(svg, "height"), at).toBe(HEIGHT);
        const [vx = 0, vy = 0, vw = 1, vh = 1] = (
          svg.getAttribute("viewBox") ?? ""
        )
          .split(" ")
          .map(Number);
        const scale = Math.min(w / vw, HEIGHT / vh);
        // Drawn, part names are 11 px or larger.
        expect(scale * NAME_SIZE, at).toBeGreaterThanOrEqual(
          MIN_NAME_PX - 1e-9,
        );
        // The view box is centered in the SVG (xMidYMid meet).
        const ox = (w - vw * scale) / 2;
        const oy = (HEIGHT - vh * scale) / 2;
        const shapes = [...svg.querySelectorAll(SHAPES)];
        expect(shapes.length, at).toBeGreaterThan(0);
        expect(svg.querySelector(".part-chip.picked"), at).not.toBeNull();
        expect(svg.querySelector(".part-chip-ring"), at).not.toBeNull();
        for (const shape of shapes) {
          const [x, y, sw, sh] = unitBox(shape);
          const left = ox + (x - vx) * scale;
          const top = oy + (y - vy) * scale;
          const what = `${at}: ${shape.parentElement?.getAttribute("class") ?? ""}`;
          expect(left, what).toBeGreaterThanOrEqual(PAD - 0.01);
          expect(top, what).toBeGreaterThanOrEqual(PAD - 0.01);
          expect(left + sw * scale, what).toBeLessThanOrEqual(w - PAD + 0.01);
          expect(top + sh * scale, what).toBeLessThanOrEqual(
            HEIGHT - PAD + 0.01,
          );
        }
      }
      // The strip is a fallback, not the rule: at every width some focus
      // views draw (at 600, Dead-letter's and On-call laptop's).
      expect(drawn).toBeGreaterThan(0);
    });
  }

  it("draws a focus view that fits after a strip, at its full height", () => {
    // Raw-events topic's focus view is the strip even at 1440; the strip's
    // frame is 40 px high. Dead-letter's focus view fits: it must draw.
    width = 1440;
    mount("sensitive-data-at-rest");
    expect(host.querySelector(".flow-strip")).not.toBeNull();
    mount("ep-dead-letter");
    expect(host.querySelector(".flow-strip")).toBeNull();
    const svg = host.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("height")).toBe(String(HEIGHT));
  });

  it("has 12 threats, so pins 4, 7 and 11 exist", () => {
    expect(EP_THREATS).toHaveLength(12);
    expect(new Set(EP_THREATS.map(({ id }) => id)).size).toBe(12);
  });
});
