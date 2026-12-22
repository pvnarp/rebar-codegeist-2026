// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import type { Component, SavedSystemModel } from "../src/extract/model";
import { ThreatMap, focusKey } from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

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

const part = (id: string, name: string): Component => ({
  id,
  name,
  kind: "process",
  boundary: null,
  source: [],
});

// Website -> Refunds API -> Archive. Archive has no threats.
const model: SavedSystemModel = {
  status: "ready",
  textHash: "h",
  message: null,
  model: {
    components: [
      part("c1", "Website"),
      part("c2", "Refunds API"),
      part("c3", "Archive"),
    ],
    flows: [
      {
        id: "f1",
        from: "c1",
        to: "c2",
        data: "Refund",
        crossesBoundary: false,
        source: [],
      },
      {
        id: "f2",
        from: "c2",
        to: "c3",
        data: "Record",
        crossesBoundary: false,
        source: [],
      },
    ],
    boundaries: [],
    assumptions: [],
  },
};

// In review order: t1 on Website; t2 and t3 on Refunds API.
const threats = [
  threat("t1", "Website"),
  threat("t2", "Refunds API"),
  threat("t3", "Refunds API"),
];

const picks: string[] = [];

/** The band, under 600 px wide, whose picks go back into its own state. */
function Host({
  start,
  pinned,
}: {
  start: string;
  pinned: readonly ReviewedThreat[];
}): ReactElement {
  const [picked, setPicked] = useState<string | null>(start);
  return (
    <>
      <input aria-label="Note" />
      <section className="map-band" aria-label="Map">
        <ThreatMap
          model={model}
          threats={threats}
          pinned={pinned}
          pickedThreatId={picked}
          onPickSection={null}
          onPickThreat={(id) => {
            picks.push(id);
            setPicked(id);
          }}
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

const mount = (start: string, pinned = threats): void => {
  act(() => {
    root.render(<Host start={start} pinned={pinned} />);
  });
};

const strip = (): Element => {
  const found = document.querySelector(".flow-strip");
  if (found === null) {
    throw new Error("no flow strip");
  }
  return found;
};

const button = (name: string): HTMLButtonElement => {
  const found = [
    ...document.querySelectorAll<HTMLButtonElement>(".flow-strip button"),
  ].find((one) => one.textContent === name);
  if (found === undefined) {
    throw new Error(`no strip button ${name}`);
  }
  return found;
};

const names = (): string[] =>
  [...document.querySelectorAll(".flow-strip button")].map(
    (one) => one.textContent,
  );

beforeEach(() => {
  picks.length = 0;
  // A 500 px wide band: the frame measures under STRIP_MAX at once.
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
    get: () => 500,
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get: () => 250,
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
  // jsdom's own getters live on Element.prototype; drop the stubs.
  Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
});

describe("flow strip names as buttons", () => {
  it("makes each name with a shown threat a button, named by its text", () => {
    mount("t2");
    expect(strip().textContent).toBe("Website → Refunds API → Archive");
    expect(names()).toEqual(["Website", "Refunds API"]);
    for (const one of document.querySelectorAll(".flow-strip button")) {
      expect(one.getAttribute("type")).toBe("button");
      expect(one.getAttribute("aria-label")).toBeNull();
    }
  });

  it("keeps a part with no shown threat as plain text, not a dead button", () => {
    mount("t2");
    expect(strip().textContent).toContain("Archive");
    expect(names()).not.toContain("Archive");
  });

  it("marks the picked part bold and aria-current", () => {
    mount("t2");
    const picked = button("Refunds API");
    expect(picked.classList).toContain("flow-strip-picked");
    expect(picked.getAttribute("aria-current")).toBe("true");
    expect(button("Website").getAttribute("aria-current")).toBeNull();
    expect(button("Website").classList).not.toContain("flow-strip-picked");
  });

  it("picks the part's first shown threat in review order", () => {
    mount("t1");
    act(() => {
      button("Refunds API").click();
    });
    expect(picks).toEqual(["t2"]);
    act(() => {
      button("Website").click();
    });
    expect(picks).toEqual(["t2", "t1"]);
  });

  it("follows the Show filter: a hidden threat is never picked", () => {
    // The filter hides t2, so Refunds API's first shown threat is t3.
    mount(
      "t1",
      [threats[0], threats[2]].filter((one) => one !== undefined),
    );
    act(() => {
      button("Refunds API").click();
    });
    expect(picks).toEqual(["t3"]);
  });

  it("shows the picked part as bold text when the filter shows none of its threats", () => {
    mount(
      "t2",
      [threats[0]].filter((one) => one !== undefined),
    );
    expect(names()).toEqual(["Website"]);
    expect(strip().innerHTML).toContain(
      '<strong class="flow-strip-picked">Refunds API</strong>',
    );
  });

  it("keeps the strip's and the arrows' screen reader names", () => {
    mount("t2");
    expect(strip().getAttribute("role")).toBe("group");
    expect(strip().getAttribute("aria-label")).toBe(
      "Refunds API and the parts one flow away",
    );
    expect(
      [...strip().querySelectorAll('[role="img"]')].map((one) =>
        one.getAttribute("aria-label"),
      ),
    ).toEqual(["flows to", "flows to"]);
  });
});

describe("focus after a strip pick", () => {
  it("keeps focus on the pressed name after the band redraws", () => {
    mount("t1");
    const pressed = button("Refunds API");
    act(() => {
      pressed.focus();
    });
    act(() => {
      pressed.click();
    });
    expect(picks).toEqual(["t2"]);
    // The pick redrew the strip around Refunds API.
    expect(strip().getAttribute("aria-label")).toBe(
      "Refunds API and the parts one flow away",
    );
    expect(document.activeElement).toBe(button("Refunds API"));
    expect(document.activeElement?.getAttribute("aria-current")).toBe("true");
  });

  it("does the same going back upstream", () => {
    mount("t2");
    act(() => {
      button("Website").focus();
    });
    act(() => {
      button("Website").click();
    });
    expect(document.activeElement).toBe(button("Website"));
  });

  it("names a strip button by its part", () => {
    mount("t2");
    expect(focusKey(button("Website"))).toMatch(/^strip:/);
    expect(focusKey(button("Website"))).not.toBe(
      focusKey(button("Refunds API")),
    );
  });
});

describe("strip button styles", () => {
  it("keeps names at the 14 px body token, wrapping, never cut", () => {
    const button = rule(".flow-strip-part");
    expect(button).toMatch(
      /font: var\(--ds-font-body, 400 14px\/20px sans-serif\);/,
    );
    expect(button).toMatch(/overflow-wrap: anywhere;/);
    expect(button).toMatch(/white-space: normal;/);
    expect(button).not.toMatch(/nowrap|text-overflow|overflow:/);
  });

  it("has a tap target at least 24 px tall", () => {
    expect(rule(".flow-strip-part")).toMatch(/min-height: 24px;/);
  });

  it("draws a focus ring with the focused border token", () => {
    expect(rule(".flow-strip-part:focus-visible")).toMatch(
      /outline: 2px solid var\(--ds-border-focused, #388bff\);/,
    );
  });

  it("keeps the picked name bold", () => {
    expect(rule(".flow-strip-part.flow-strip-picked")).toMatch(
      /font-weight: var\(--ds-font-weight-bold, 700\);/,
    );
  });

  it("uses only design tokens for color, type, space and outline", () => {
    for (const selector of [
      ".flow-strip-part",
      ".flow-strip-part:hover",
      ".flow-strip-part.flow-strip-picked",
      ".flow-strip-part:focus-visible",
    ]) {
      for (const [, prop = "", value = ""] of rule(selector).matchAll(
        /([a-z-]+): ([^;]+);/g,
      )) {
        if (/color|font|padding|background|border|outline$/.test(prop)) {
          expect(
            value.includes("var(--ds-") || /^(0|none)$/.test(value),
            `${selector} ${prop}: ${value}`,
          ).toBe(true);
        }
      }
    }
  });
});
