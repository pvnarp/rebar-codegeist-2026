// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import type { SavedSystemModel } from "../src/extract/model";
import {
  NAME_SIZE,
  chipLabel,
  chipOrder,
  chipSegments,
  chipText,
  drawnBounds,
  labelBounds,
  partChipBounds,
  partChipWidth,
  shownLabels,
  type Bounds,
  type MapLayout,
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

// In review order: a medium, a dismissed high, a critical and a low on
// Loader; a high on Website; nothing on Archive.
const t1 = threat("t1", "Loader", "Medium");
const t2 = threat("t2", "Loader", "High", "dismissed");
const t3 = threat("t3", "Loader", "Critical");
const t4 = threat("t4", "Website", "High");
const t5 = threat("t5", "Loader", "Low", "accepted");
const threats = [t1, t2, t3, t4, t5];

const html = (picked: string | null, band = false): string =>
  renderToStaticMarkup(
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

/** Each part chip's visible text, in drawing order. */
const chipTexts = (markup: string): string[] =>
  [...markup.matchAll(/<g class="part-chip[^"]*"[^>]*>(.*?)<\/g>/g)].map(
    ([, inner = ""]) => inner.replace(/<[^>]+>/g, ""),
  );

describe("chipSegments and chipText", () => {
  it("counts a part's threats by severity in words, worst first, the dismissed last", () => {
    expect(chipText(chipSegments([t1, t2, t3, t5]))).toBe(
      "1 crit · 1 med · 1 low · 1 dismissed",
    );
    expect(chipSegments([t1, t2, t3, t5]).map(({ level }) => level)).toEqual([
      "critical",
      "medium",
      "low",
      "dismissed",
    ]);
  });

  it("writes the spec's examples", () => {
    const high = threat("h", "P", "High");
    const crit = threat("c", "P", "Critical");
    const med = threat("m", "P", "Medium");
    expect(chipText(chipSegments([high, crit]))).toBe("1 crit · 1 high");
    expect(chipText(chipSegments([med, high, high]))).toBe("2 high · 1 med");
    expect(chipText(chipSegments([med]))).toBe("1 med");
  });

  it("never counts a dismissed threat into a severity", () => {
    const gone = threat("g", "P", "Critical", "dismissed");
    expect(chipText(chipSegments([gone, gone]))).toBe("2 dismissed");
    expect(chipSegments([])).toEqual([]);
  });
});

describe("chipLabel", () => {
  it("names the part, its threat count and each severity in full words", () => {
    const high = threat("h", "P", "High");
    expect(chipLabel("Raw-events topic", [high, high, high])).toBe(
      "Raw-events topic: 3 threats, 3 high",
    );
    expect(chipLabel("Loader", [t1, t2, t3, t5])).toBe(
      "Loader: 4 threats, 1 critical, 1 medium, 1 low, 1 dismissed",
    );
    expect(chipLabel("Website", [t4])).toBe("Website: 1 threat, 1 high");
  });
});

describe("chipOrder", () => {
  it("lists worst first, ties in review order, the dismissed last", () => {
    const highA = threat("a", "P", "High");
    const highB = threat("b", "P", "High");
    expect(
      chipOrder([t1, highA, t2, t3, highB, t5]).map(({ id }) => id),
    ).toEqual(["t3", "a", "b", "t1", "t5", "t2"]);
  });
});

describe("the map's part chips", () => {
  it("shows one chip per part with shown threats in Map only, and no pin or number", () => {
    const markup = html("t4");
    expect(chipTexts(markup)).toEqual([
      "1 high",
      "1 crit · 1 med · 1 low · 1 dismissed",
    ]);
    expect(markup).not.toContain("map-pin");
    expect(markup).not.toContain("pin-more");
    expect(markup).not.toContain("Pin ");
    // Archive has no threats, so no chip.
    expect(markup).not.toContain('data-part="c3"');
  });

  it("colors each segment by its severity, the dismissed neutral", () => {
    const markup = html(null);
    for (const level of ["critical", "medium", "low", "dismissed", "high"]) {
      expect(markup).toContain(`class="part-chip-seg seg-${level}"`);
    }
  });

  it("names each chip by its counts, one keyboard stop per chip", () => {
    const markup = html(null);
    expect(markup).toContain(
      'aria-label="Loader: 4 threats, 1 critical, 1 medium, 1 low, 1 dismissed"',
    );
    expect(
      markup.match(/class="part-chip[^"]*" role="button" tabindex="0"/g),
    ).toHaveLength(2);
  });

  it("rings only the picked part's chip, 2 px in the focused border", () => {
    const markup = html("t3");
    expect(markup).toContain(
      '<g class="part-chip picked" role="button" tabindex="0" aria-label="Loader: 4 threats',
    );
    expect(markup.match(/part-chip-ring/g)).toHaveLength(1);
    expect(markup).toContain('aria-current="true" data-part="c2"');
  });

  it("shows only the picked part's chip on the band", () => {
    const markup = html("t3", true);
    expect(chipTexts(markup)).toEqual(["1 crit · 1 med · 1 low · 1 dismissed"]);
    expect(markup).toContain('aria-label="1 more threat on Website"');
    expect(html(null, true)).not.toContain("part-chip");
  });

  it("counts only the threats the Show filter shows", () => {
    const markup = renderToStaticMarkup(
      <ThreatMap
        model={model}
        threats={threats}
        pinned={[t1, t3, t4]}
        pickedThreatId={null}
        onPickSection={null}
        onPickThreat={() => undefined}
        aspect={1.6}
      />,
    );
    expect(chipTexts(markup)).toEqual(["1 high", "1 crit · 1 med"]);
  });
});

describe("a part chip's list", () => {
  let host: HTMLDivElement;
  let root: Root;
  const onPick = vi.fn();

  beforeEach(() => {
    onPick.mockClear();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root.render(
        <ThreatMap
          model={model}
          threats={threats}
          pinned={threats}
          pickedThreatId="t1"
          onPickSection={null}
          onPickThreat={onPick}
          aspect={1.6}
        />,
      );
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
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

  it("lists the part's threats on focus, worst first, by severity word and title", () => {
    expect(rows()).toEqual([]);
    act(() => {
      chip("c2").focus();
    });
    expect(rows()).toEqual([
      "Critical Threat t3",
      "Medium Threat t1",
      "Low Threat t5",
      "Dismissed Threat t2",
    ]);
    const list = host.querySelector(".chip-list");
    expect(chip("c2").getAttribute("aria-describedby")).toBe(list?.id);
    expect(list?.textContent).not.toMatch(/\b(Pin|#)\s*\d/);
  });

  it("lists on hover and hides when the mouse leaves", () => {
    act(() => {
      chip("c1").dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    expect(rows()).toEqual(["High Threat t4"]);
    act(() => {
      chip("c1").dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    });
    expect(rows()).toEqual([]);
  });

  it("hides the list on Escape and keeps focus on the chip", () => {
    act(() => {
      chip("c2").focus();
    });
    const escape = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      chip("c2").dispatchEvent(escape);
    });
    expect(rows()).toEqual([]);
    expect(escape.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(chip("c2"));
    expect(chip("c2").hasAttribute("aria-describedby")).toBe(false);
  });

  it("hides the list when focus leaves the chip", () => {
    act(() => {
      chip("c2").focus();
    });
    act(() => {
      chip("c2").blur();
    });
    expect(rows()).toEqual([]);
  });

  it("picks the part's next shown threat on a click, Enter or Space", () => {
    // t1 is picked; Loader's threats in review order are t1, t2, t3, t5.
    act(() => {
      chip("c2").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onPick.mock.lastCall?.[0]).toBe("t2");
    act(() => {
      chip("c2").dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    expect(onPick.mock.lastCall?.[0]).toBe("t2");
    expect(onPick).toHaveBeenCalledTimes(2);
    // On another part, the first of its threats.
    act(() => {
      chip("c1").dispatchEvent(
        new KeyboardEvent("keydown", { key: " ", bubbles: true }),
      );
    });
    expect(onPick.mock.lastCall?.[0]).toBe("t4");
  });
});

describe("a part chip's place", () => {
  const box = { x: 100, y: 200, width: 120, height: 48 };

  it("sits on the box's top right edge and never covers a two-line name", () => {
    const width = partChipWidth("1 crit · 1 high");
    const chip = partChipBounds(box, width, true);
    expect(chip.x + chip.w).toBeLessThanOrEqual(box.x + box.width + 13);
    // A two-line name's first line is centered 0.6em above the middle.
    const nameTop = box.y + box.height / 2 - 0.6 * NAME_SIZE - NAME_SIZE / 2;
    expect(chip.y + chip.h).toBeLessThanOrEqual(nameTop);
  });

  const layout: MapLayout = {
    width: 400,
    height: 300,
    zones: [],
    boxes: [
      {
        id: "p",
        name: "P",
        lines: ["P"],
        kind: "process",
        ...box,
      },
    ],
    arrows: [],
  };

  it("keeps a chip wider than its box inside the drawn bounds", () => {
    const width = partChipWidth(
      "1 crit · 1 high · 1 med · 1 low · 2 dismissed",
    );
    const chip = partChipBounds(box, width, true);
    expect(chip.x).toBeLessThan(box.x);
    expect(drawnBounds(layout).x).toBe(box.x);
    const bounds = drawnBounds(layout, new Map([["p", width]]));
    expect(bounds.x).toBeLessThanOrEqual(chip.x);
    expect(bounds.y).toBeLessThanOrEqual(chip.y);
  });

  it("hides a flow label that would sit on a chip", () => {
    const width = partChipWidth(
      "1 crit · 1 high · 1 med · 1 low · 2 dismissed",
    );
    const chip = partChipBounds(box, width, true);
    // A label left of the box, at the chip's height: clear of the box.
    const arrow = {
      id: "f",
      from: "a",
      to: "b",
      data: "Data",
      label: "Data",
      crossesBoundary: false,
      points: [
        { x: 0, y: 290 },
        { x: 10, y: 290 },
      ],
      labelAt: { x: chip.x + 14, y: chip.y + 6 + NAME_SIZE },
    };
    const label: Bounds = labelBounds(arrow);
    expect(label.x + label.w).toBeLessThan(box.x);
    const drawn = { ...layout, arrows: [arrow] };
    expect([...shownLabels(drawn)]).toEqual(["f"]);
    expect([...shownLabels(drawn, new Map([["p", width]]))]).toEqual([]);
  });
});

describe("part chip styles", () => {
  const css = readFileSync("static/map/src/styles.css", "utf8");
  const rule = (selector: string): string => {
    const at = css.indexOf(`\n${selector} {`);
    expect(at, selector).toBeGreaterThanOrEqual(0);
    const open = css.indexOf("{", at);
    return css.slice(open + 1, css.indexOf("}", open));
  };

  it("rings the picked chip 2 px in --ds-border-focused, as the picked gutter tag", () => {
    const ring = rule(".map .part-chip .part-chip-ring");
    expect(ring).toMatch(/stroke: var\(--ds-border-focused, #388bff\);/);
    expect(ring).toMatch(/stroke-width: 2;/);
  });

  it("takes every chip and list color from a --ds token", () => {
    const selectors = [
      ".map .part-chip .part-chip-box",
      ".map .part-chip .part-chip-join",
      ".map .seg-critical",
      ".map .seg-high",
      ".map .seg-medium",
      ".map .seg-low",
      ".map .seg-dismissed",
      ".map .part-chip:focus-visible .part-chip-box",
      ".map .chip-list rect",
      ".map .chip-list text",
    ];
    for (const selector of selectors) {
      const body = rule(selector).replace(
        /var\(--ds-[a-z-]+, #[0-9a-f]+\)/g,
        "",
      );
      expect(body, selector).not.toMatch(/#[0-9a-f]{3,8}|rgb|hsl/);
      expect(rule(selector), selector).toMatch(/var\(--ds-/);
    }
  });
});
