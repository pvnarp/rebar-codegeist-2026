// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import type { SavedSystemModel } from "../src/extract/model";
import {
  chipListAt,
  partChipBounds,
  partChipWidth,
  type Bounds,
} from "../static/map/src/map";
import { ThreatMap } from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const threat = (
  id: string,
  part: string,
  severity: ReviewedThreat["severity"],
  status: ReviewedThreat["review"]["status"] = "draft",
): ReviewedThreat => ({
  id,
  part,
  stride: "T",
  title: `Threat ${id}`,
  attackStory: [],
  likelihood: { level: "medium", why: "" },
  impact: { level: "high", why: "" },
  severity,
  source: ["s1"],
  mitigation: "",
  acceptanceCriteria: [],
  origin: "ai",
  quotes: [],
  review: {
    status,
    dismissReason: status === "dismissed" ? "duplicate" : null,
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
      { id: "c2", name: "Loader", kind: "process", boundary: null, source: [] },
      { id: "c3", name: "Archive", kind: "store", boundary: null, source: [] },
    ],
    flows: [
      {
        id: "f1",
        from: "c1",
        to: "c2",
        data: "Event",
        crossesBoundary: false,
        source: [],
      },
    ],
    boundaries: [],
    assumptions: [],
  },
};

const t1 = threat("t1", "Loader", "Medium");
const t2 = threat("t2", "Loader", "High", "dismissed");
const t3 = threat("t3", "Loader", "Critical");
const t4 = threat("t4", "Website", "High");
const t5 = threat("t5", "Loader", "Low", "accepted");
const threats = [t1, t2, t3, t4, t5];

const meets = (a: Bounds, b: Bounds): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const rectOf = (rect: Element | null): Bounds => {
  if (rect === null) {
    throw new Error("no rect");
  }
  const n = (name: string): number => Number(rect.getAttribute(name));
  return { x: n("x"), y: n("y"), w: n("width"), h: n("height") };
};

describe("chipListAt", () => {
  const box = { x: 100, y: 200, width: 120, height: 48 };
  const width = partChipWidth("1 crit · 1 med · 1 low · 1 dismissed");
  const size = { w: 160, h: 70 };
  const boxRect: Bounds = { x: 100, y: 200, w: 120, h: 48 };

  it("puts the list above the chip when it fits there, clear of the box", () => {
    const view = { x: 0, y: 0, w: 600, h: 600 };
    const at = chipListAt(box, width, size, view);
    const chip = partChipBounds(box, width, true);
    expect(at.y + size.h).toBeLessThanOrEqual(chip.y);
    expect(at.y).toBeGreaterThanOrEqual(view.y);
    expect(meets({ ...at, ...size }, boxRect)).toBe(false);
    // Right-aligned to the chip.
    expect(at.x + size.w).toBe(chip.x + chip.w);
  });

  it("puts it under the box when there is no room above", () => {
    const view = { x: 0, y: 190, w: 600, h: 400 };
    const at = chipListAt(box, width, size, view);
    expect(at.y).toBeGreaterThanOrEqual(box.y + box.height);
    expect(at.y + size.h).toBeLessThanOrEqual(view.y + view.h);
    expect(meets({ ...at, ...size }, boxRect)).toBe(false);
  });

  it("never covers the box, even when neither side has room", () => {
    for (const view of [
      { x: 0, y: 190, w: 600, h: 80 },
      { x: 0, y: 150, w: 600, h: 130 },
      { x: 0, y: 120, w: 600, h: 140 },
    ]) {
      const at = chipListAt(box, width, size, view);
      expect(meets({ ...at, ...size }, boxRect), JSON.stringify(view)).toBe(
        false,
      );
    }
  });

  it("keeps its left edge inside the view", () => {
    const view = { x: 40, y: 0, w: 600, h: 600 };
    const wide = { w: 400, h: 22 };
    expect(chipListAt(box, width, wide, view).x).toBe(40);
  });
});

describe("a part chip's list on the map", () => {
  let host: HTMLDivElement;
  let root: Root;

  const draw = (picked: string | null, band = false): void => {
    act(() => {
      root.render(
        <ThreatMap
          model={model}
          threats={threats}
          pinned={threats}
          pickedThreatId={picked}
          onPickSection={null}
          onPickThreat={() => undefined}
          aspect={1.6}
          band={band}
        />,
      );
    });
  };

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
    vi.restoreAllMocks();
  });

  const chip = (part: string): SVGGElement => {
    const found = host.querySelector<SVGGElement>(
      `.part-chip[data-part="${part}"]`,
    );
    if (found === null) {
      throw new Error(`no chip on ${part}`);
    }
    return found;
  };
  const rows = (): string[] =>
    [...host.querySelectorAll('.chip-list [role="listitem"]')].map(
      (row) => row.textContent,
    );
  const enter = (part: string): void => {
    act(() => {
      chip(part).dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
  };
  const leave = (part: string): void => {
    act(() => {
      chip(part).dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    });
  };
  const focus = (part: string): void => {
    act(() => {
      chip(part).focus();
    });
  };
  const escape = (part: string): void => {
    act(() => {
      chip(part).dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
  };
  const loader = [
    "Critical Threat t3",
    "Medium Threat t1",
    "Low Threat t5",
    "Dismissed Threat t2",
  ];

  const partBox = (part: string): Bounds =>
    rectOf(
      [...host.querySelectorAll(".node")]
        .find((node) => node.querySelector(`[data-part="${part}"]`) !== null)
        ?.querySelector(":scope > rect") ?? null,
    );

  it("never covers its part's box or name in Map only", () => {
    draw(null);
    for (const part of ["c1", "c2"]) {
      focus(part);
      const list = rectOf(host.querySelector(".chip-list rect"));
      expect(meets(list, partBox(part)), part).toBe(false);
    }
  });

  it("never covers its part's box or name on the band", () => {
    draw("t3", true);
    focus("c2");
    expect(rows()).toEqual(loader);
    const list = rectOf(host.querySelector(".chip-list rect"));
    expect(meets(list, partBox("c2"))).toBe(false);
  });

  it("stays open when the mouse leaves a chip that has keyboard focus", () => {
    draw(null);
    focus("c2");
    enter("c2");
    leave("c2");
    expect(rows()).toEqual(loader);
    expect(chip("c2").getAttribute("aria-describedby")).toBe(
      host.querySelector(".chip-list")?.id,
    );
  });

  it("shows a hovered chip's list over the focused one, then goes back to it", () => {
    draw(null);
    focus("c2");
    enter("c1");
    expect(rows()).toEqual(["High Threat t4"]);
    leave("c1");
    expect(rows()).toEqual(loader);
    expect(document.activeElement).toBe(chip("c2"));
  });

  it("hides on mouse leave once the chip has lost focus", () => {
    draw(null);
    focus("c2");
    act(() => {
      chip("c2").blur();
    });
    enter("c2");
    expect(rows()).toEqual(loader);
    leave("c2");
    expect(rows()).toEqual([]);
  });

  it("hides on mouse leave when the chip was focused by a click, not the keyboard", () => {
    draw(null);
    const { value: matches } = Object.getOwnPropertyDescriptor(
      Element.prototype,
      "matches",
    ) as { value: (selector: string) => boolean };
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (
      this: Element,
      selector: string,
    ) {
      return selector === ":focus-visible"
        ? false
        : Reflect.apply(matches, this, [selector]);
    });
    enter("c2");
    focus("c2");
    leave("c2");
    expect(rows()).toEqual([]);
  });

  it("keeps Escape's hide, and focus on the chip, when the mouse leaves", () => {
    draw(null);
    focus("c2");
    enter("c2");
    escape("c2");
    expect(rows()).toEqual([]);
    leave("c2");
    expect(rows()).toEqual([]);
    expect(document.activeElement).toBe(chip("c2"));
    // Hovering again shows it again.
    enter("c2");
    expect(rows()).toEqual(loader);
  });
});
