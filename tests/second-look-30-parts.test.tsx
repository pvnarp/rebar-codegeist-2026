// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import { partKey, type PartChange } from "../src/drift/diff";
import type { SavedSystemModel, SystemModel } from "../src/extract/model";
import { EP_THREATS } from "../scripts/screenshots/event-pipeline";
import { SecondLookBanner } from "../static/map/src/SecondLook";
import { ThreatMap } from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; nothing here calls it.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** A redraw stops at 20 parts, and the reviewed parts it left out are
 * added after that, so a compared model can hold 30. */
const NAMES = Array.from(
  { length: 30 },
  (_, i) => `Order service number ${String(i + 1)}`,
);

/** 30 parts in three boundaries of ten, in a chain, and all of them
 * sending to the first, which makes its focus view the largest one. */
const parts: SystemModel = {
  components: NAMES.map((name, i) => ({
    id: `c${String(i + 1)}`,
    name,
    kind: "process",
    boundary: `b${String(Math.floor(i / 10) + 1)}`,
    source: [`s${String(i + 1)}`],
  })),
  flows: [
    ...NAMES.slice(1).map((_, i) => ({ from: i + 2, to: 1 })),
    ...NAMES.slice(2).map((_, i) => ({ from: i + 2, to: i + 3 })),
  ].map(({ from, to }, i) => ({
    id: `f${String(i + 1)}`,
    from: `c${String(from)}`,
    to: `c${String(to)}`,
    data: "order",
    crossesBoundary: false,
    source: ["s1"],
  })),
  boundaries: [1, 2, 3].map((n) => ({
    id: `b${String(n)}`,
    name: `Zone ${String(n)}`,
    source: ["s1"],
  })),
  assumptions: [],
};
const model: SavedSystemModel = {
  status: "ready",
  textHash: "a".repeat(64),
  message: null,
  model: parts,
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

/** The band draws at its default frame here: jsdom measures nothing. */
const mountMap = (band: boolean, threats: ReviewedThreat[] = []): void => {
  act(() => {
    root.render(
      <ThreatMap
        model={model}
        threats={threats}
        pinned={threats}
        pickedThreatId={threats[0]?.id ?? null}
        onPickSection={null}
        changed={new Set(NAMES.map(partKey))}
        onPickThreat={() => undefined}
        aspect={band ? 3.4 : 1.6}
        band={band}
        onOpenFullMap={() => undefined}
      />,
    );
  });
};

const numbers = (element: Element, names: string[]): number[] =>
  names.map((name) => Number(element.getAttribute(name)));

describe("a second look at 30 parts", () => {
  it("names every changed part on the card, with none cut", () => {
    const changes = NAMES.map((name): PartChange => ({
      change: "changed",
      kind: "component",
      name,
      ends: [],
    }));
    act(() => {
      root.render(
        <SecondLookBanner
          secondLook={{ pageVersion: 7, changes, removedQuotes: [] }}
          canEdit
          busy={false}
          onCheck={() => undefined}
        />,
      );
    });
    expect(host.querySelector("p")?.textContent).toBe(
      `30 parts changed since review: ${NAMES.map((name) => `${name} (changed)`).join(", ")}.`,
    );
    expect(host.querySelector("button")?.textContent).toBe(
      "Check the changed parts",
    );
  });

  it("draws every part in Map only: whole names, marked changed, apart and in view", () => {
    mountMap(false);
    const nodes = [...host.querySelectorAll(".node")];
    expect(
      nodes.map((node) =>
        [...node.querySelectorAll("text tspan")]
          .map(({ textContent }) => textContent)
          .join(" "),
      ),
    ).toEqual(NAMES);
    expect(host.querySelectorAll(".node.changed")).toHaveLength(30);
    expect(host.querySelectorAll(".flow")).toHaveLength(57);

    const [left = NaN, top = NaN, width = NaN, height = NaN] = (
      host.querySelector("svg.pannable")?.getAttribute("viewBox") ?? ""
    )
      .split(" ")
      .map(Number);
    const boxes = nodes.map((node) => {
      const rect = node.querySelector("rect");
      const [x = NaN, y = NaN, w = NaN, h = NaN] =
        rect === null ? [] : numbers(rect, ["x", "y", "width", "height"]);
      return { x, y, w, h };
    });
    for (const { x, y, w, h } of boxes) {
      expect(x).toBeGreaterThanOrEqual(left);
      expect(y).toBeGreaterThanOrEqual(top);
      expect(x + w).toBeLessThanOrEqual(left + width);
      expect(y + h).toBeLessThanOrEqual(top + height);
    }
    const overlaps = boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter(
          (b) =>
            a.x < b.x + b.w &&
            b.x < a.x + a.w &&
            a.y < b.y + b.h &&
            b.y < a.y + a.h,
        ),
    );
    expect(overlaps).toEqual([]);
  });

  it("shows the band as counts that add up to 30, with the full map one click away", () => {
    mountMap(true);
    expect(
      [...host.querySelectorAll(".band-zone")].map(
        ({ textContent }) => textContent,
      ),
    ).toEqual([
      "Zone 110 parts, 0 threats",
      "Zone 210 parts, 0 threats",
      "Zone 310 parts, 0 threats",
    ]);
    expect(host.querySelector(".open-full-map")).not.toBeNull();
  });

  it("names all 29 neighbors of a picked part in the band", () => {
    const [threat] = EP_THREATS;
    if (threat === undefined) {
      throw new Error("The fixture has no threats.");
    }
    mountMap(true, [{ ...threat, part: NAMES[0] ?? "" }]);
    const strip = host.querySelector(".flow-strip");
    expect(strip?.querySelector(".flow-strip-side")?.textContent).toBe(
      NAMES.slice(1).join(", "),
    );
    expect(strip?.querySelector(".flow-strip-picked")?.textContent).toBe(
      NAMES[0],
    );
  });
});
