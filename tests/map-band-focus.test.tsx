// @vitest-environment jsdom
import { act, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import type { SavedSystemModel } from "../src/extract/model";
import { ThreatMap, focusKey } from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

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
        name: "Raw-events topic",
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
        data: "Event",
        crossesBoundary: false,
        source: [],
      },
    ],
    boundaries: [],
    assumptions: [],
  },
};

// In review order: t1 on Website; t2, t3 and t4 on Raw-events topic.
const threats = [
  threat("t1", "Website"),
  threat("t2", "Raw-events topic"),
  threat("t3", "Raw-events topic"),
  threat("t4", "Raw-events topic"),
];

/** How the test changes the pick from outside the band, like j or k. */
const outside: { pick: (id: string | null) => void } = {
  pick: () => undefined,
};

/**
 * The review in small: a text field and a stand-in gutter tag outside the
 * band, and the band, whose picks go back into the same state.
 */
function Host({ start }: { start: string | null }): ReactElement {
  const [picked, setPicked] = useState(start);
  outside.pick = setPicked;
  return (
    <>
      <input aria-label="Note" />
      <button type="button" className="gutter-pin">
        HIGH
      </button>
      <output className="picked-id">{picked}</output>
      <section className="map-band" aria-label="Map">
        <ThreatMap
          model={model}
          threats={threats}
          pinned={threats}
          pickedThreatId={picked}
          onPickSection={null}
          onPickThreat={setPicked}
          aspect={3.4}
          band
          onOpenFullMap={() => undefined}
        />
      </section>
    </>
  );
}

let host: HTMLDivElement;
let root: Root;

const mount = (start: string | null): void => {
  act(() => {
    root.render(<Host start={start} />);
  });
};

const badge = (part: string): Element => {
  const found = [...document.querySelectorAll(".more-badge")].find((one) =>
    (one.getAttribute("aria-label") ?? "").endsWith(` on ${part}`),
  );
  if (found === undefined) {
    throw new Error(`no +N on ${part}`);
  }
  return found;
};

const focus = (element: Element | null): void => {
  if (element === null) {
    throw new Error("nothing to focus");
  }
  act(() => {
    (element as HTMLElement).focus();
  });
  expect(document.activeElement).toBe(element);
};

const press = (element: Element, key: string): void => {
  act(() => {
    element.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
};

const pickFromOutside = (id: string | null): void => {
  act(() => {
    outside.pick(id);
  });
};

const pickedChip = (): Element | null =>
  document.querySelector(".part-chip.picked");

/** The picked part's chip, which must be drawn. */
const chip = (): Element => {
  const found = pickedChip();
  if (found === null) {
    throw new Error("no picked chip");
  }
  return found;
};

/** The picked threat's id, as the review holds it. */
const pickedId = (): string | null | undefined =>
  document.querySelector(".picked-id")?.textContent;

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
  vi.unstubAllGlobals();
});

describe("band focus across a redraw", () => {
  it("redraws the band on a pick, so focus would otherwise drop", () => {
    mount("t1");
    const before = document.querySelector(".band-fade");
    pickFromOutside("t2");
    expect(document.querySelector(".band-fade")).not.toBe(before);
  });

  it("moves focus to the picked part's chip when j or k picks a threat on another part", () => {
    mount("t2");
    focus(pickedChip());
    pickFromOutside("t1");
    expect(document.activeElement).toBe(pickedChip());
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Website: 1 threat, 1 high",
    );
  });

  it("keeps focus on a part's +N when the pick changes from outside", () => {
    mount("t2");
    focus(badge("Website"));
    pickFromOutside("t3");
    expect(document.activeElement).toBe(badge("Website"));
  });

  it("moves focus from a part's +N to its chip when the pick lands on that part", () => {
    mount("t1");
    focus(badge("Raw-events topic"));
    pickFromOutside("t2");
    expect(document.activeElement).toBe(pickedChip());
    expect(document.activeElement?.getAttribute("data-part")).toBe("c2");
  });

  it("keeps focus on the chip that picked, on Enter and on Space", () => {
    mount("t2");
    focus(pickedChip());
    press(chip(), "Enter");
    expect(pickedId()).toBe("t3");
    expect(document.activeElement).toBe(pickedChip());
    press(chip(), " ");
    expect(pickedId()).toBe("t4");
    expect(document.activeElement).toBe(pickedChip());
  });

  it("moves focus to the picked part's chip when its part has no +N left", () => {
    mount("t2");
    focus(badge("Website"));
    press(badge("Website"), "Enter");
    expect(pickedId()).toBe("t1");
    expect(document.querySelectorAll(".more-badge")).toHaveLength(1);
    expect(document.activeElement).toBe(pickedChip());
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Website: 1 threat, 1 high",
    );
  });

  it("keeps focus on Open full map when the focus view changes part", () => {
    mount("t1");
    const link = document.querySelector(".open-full-map");
    focus(link);
    pickFromOutside("t2");
    expect(document.activeElement).toBe(
      document.querySelector(".open-full-map"),
    );
    expect(document.activeElement).not.toBe(document.body);
  });

  it("never steals focus from a text field or a gutter tag", () => {
    mount("t1");
    const field = document.querySelector("input") as Element;
    focus(field);
    pickFromOutside("t2");
    expect(document.activeElement).toBe(field);
    const gutterPin = document.querySelector(".gutter-pin");
    focus(gutterPin);
    pickFromOutside("t3");
    expect(document.activeElement).toBe(gutterPin);
  });

  it("does not focus the band when nothing had focus", () => {
    mount("t1");
    expect(document.activeElement).toBe(document.body);
    pickFromOutside("t2");
    expect(document.activeElement).toBe(document.body);
  });

  it("keeps focus the same way with reduced motion on", () => {
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          matches: query.includes("prefers-reduced-motion: reduce"),
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(
      true,
    );
    mount("t2");
    focus(badge("Website"));
    pickFromOutside("t3");
    expect(document.activeElement).toBe(badge("Website"));
    focus(pickedChip());
    pickFromOutside("t4");
    expect(document.activeElement).toBe(pickedChip());
  });
});

describe("focusKey", () => {
  it("names only band controls, by what outlives the redraw", () => {
    mount("t1");
    expect(focusKey(badge("Raw-events topic"))).toMatch(/^more:/);
    expect(focusKey(pickedChip())).toBe("chip:c1");
    expect(focusKey(document.querySelector(".open-full-map"))).toBe(
      "open-full-map",
    );
    expect(focusKey(document.querySelector("input"))).toBeNull();
    expect(focusKey(document.querySelector(".gutter-pin"))).toBeNull();
    expect(focusKey(null)).toBeNull();
  });
});
