// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedSystemModel } from "../src/extract/model";
import {
  EP_MODEL_LONG_LABEL,
  EP_THREATS,
  LONG_LABEL,
} from "../scripts/screenshots/event-pipeline";
import { layoutMap } from "../static/map/src/map";
import { ThreatMap } from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HEIGHT = 250;
/** Threat 11: replay double count, on Loader (c9). Its focus view holds
 * Clean-events topic to Loader (f8), the flow with LONG_LABEL. */
const ELEVEN = "ep-replay";
/** The widest part box, in drawing units (map.ts BOX_MAX). A flow label
 * may take at most this much room, so it never widens the map more than
 * one more part would. */
const WIDEST_BOX = 200;

/** The long-label model with that label empty instead: the same map with
 * no room taken for the label at all. */
const NO_LABEL: SavedSystemModel =
  EP_MODEL_LONG_LABEL.status === "ready"
    ? {
        ...EP_MODEL_LONG_LABEL,
        model: {
          ...EP_MODEL_LONG_LABEL.model,
          flows: EP_MODEL_LONG_LABEL.model.flows.map((flow) =>
            flow.id === "f8" ? { ...flow, data: "" } : flow,
          ),
        },
      }
    : EP_MODEL_LONG_LABEL;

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

const mount = (
  picked: string | null,
  band: boolean,
  model: SavedSystemModel = EP_MODEL_LONG_LABEL,
): void => {
  act(() => {
    root.render(
      <ThreatMap
        model={model}
        threats={EP_THREATS}
        pinned={EP_THREATS}
        pickedThreatId={picked}
        onPickSection={null}
        onPickThreat={() => undefined}
        aspect={3.4}
        band={band}
        onOpenFullMap={() => undefined}
      />,
    );
  });
};

/** The drawn SVG's view box width, in drawing units. */
const viewWidth = (): number => {
  const box = host.querySelector("svg.pannable")?.getAttribute("viewBox");
  return Number(box?.split(" ")[2] ?? Number.NaN);
};

/** The long label's text in the drawing, and its tip when hidden. */
const expectWholeWrapped = (at: string): void => {
  const flow = host.querySelector<SVGGElement>('.flow[data-flow="f8"]');
  const label = flow?.querySelector("text.flow-label");
  expect(label?.textContent, at).toBe(LONG_LABEL);
  expect(label?.textContent, at).not.toMatch(/(…|\.\.\.)\s*$/);
  // Wrapped: more than one line, each its own tspan.
  expect(label?.querySelectorAll("tspan").length, at).toBeGreaterThan(1);
  if (label?.classList.contains("label-hidden") === true) {
    // #123: hidden because it touches something; focus shows it whole.
    expect(flow?.getAttribute("tabindex"), at).toBe("0");
    act(() => {
      flow?.focus();
    });
    const tip = host.querySelector(".flow-tip");
    expect(tip?.textContent, at).toBe(LONG_LABEL);
    expect(tip?.querySelectorAll("tspan").length, at).toBeGreaterThan(1);
    act(() => {
      flow?.blur();
    });
  }
};

describe("a 120-character flow label wraps and never widens the map", () => {
  it("is 120 characters", () => {
    expect(LONG_LABEL).toHaveLength(120);
  });

  for (const direction of ["LR", "TB"] as const) {
    it(`takes no more room than the widest part box (${direction})`, () => {
      const long =
        EP_MODEL_LONG_LABEL.status === "ready"
          ? EP_MODEL_LONG_LABEL.model
          : null;
      const none = NO_LABEL.status === "ready" ? NO_LABEL.model : null;
      expect(long).not.toBeNull();
      expect(none).not.toBeNull();
      if (long === null || none === null) {
        return;
      }
      const grown =
        layoutMap(long, direction).width - layoutMap(none, direction).width;
      expect(grown).toBeLessThanOrEqual(WIDEST_BOX);
    });
  }

  for (const w of [1440, 1024]) {
    it(`on the band at ${String(w)} px, the focus view stays inside its frame at full size`, () => {
      width = w;
      mount(ELEVEN, true);
      const at = `band at ${String(w)}`;
      // The drawing, not the strip: names stay at full size.
      expect(host.querySelector(".flow-strip"), at).toBeNull();
      const svg = host.querySelector("svg.pannable");
      expect(svg, at).not.toBeNull();
      // The SVG is the frame's width, and the view box shows no more
      // drawing units than the frame has px: the map was not shrunk to
      // fit, so it is no wider than its container.
      expect(Number(svg?.getAttribute("width")), at).toBe(w);
      expect(viewWidth(), at).toBeLessThanOrEqual(w);
      expectWholeWrapped(at);
    });
  }

  for (const w of [1440, 500]) {
    it(`in Map only at ${String(w)} px, the label adds no more width than the widest part box`, () => {
      width = w;
      mount(ELEVEN, false, NO_LABEL);
      const without = viewWidth();
      mount(ELEVEN, false);
      const at = `Map only at ${String(w)}`;
      expect(viewWidth() - without, at).toBeLessThanOrEqual(WIDEST_BOX);
      expectWholeWrapped(at);
    });
  }
});
