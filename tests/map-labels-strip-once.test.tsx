// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedSystemModel } from "../src/extract/model";
import {
  EP_MODEL,
  EP_MODEL_TWO_WAY,
  EP_THREATS,
} from "../scripts/screenshots/event-pipeline";
import { flowStrip, flowStripIds } from "../static/map/src/map";
import { FlowStripView, ThreatMap } from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HEIGHT = 250;
const WIDTHS = [1440, 1024, 800, 600, 500];
/** Threat 7: sensitive data at rest, on Raw-events topic (c5). */
const SEVEN = "sensitive-data-at-rest";

const ready = EP_MODEL.status === "ready" ? EP_MODEL.model : null;
const dataOf = new Map((ready?.flows ?? []).map(({ id, data }) => [id, data]));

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

const mount = (
  picked: string | null,
  band: boolean,
  model: SavedSystemModel = EP_MODEL,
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

const ELLIPSIS = /(…|\.\.\.)\s*$/;

describe("flow labels are never cut (Event pipeline sample)", () => {
  it("has a flow label longer than the old 28 character cut", () => {
    expect(
      [...dataOf.values()].some((data) => data.length > 28),
      "the fixture must test a long label",
    ).toBe(true);
  });

  for (const w of WIDTHS) {
    it(`at ${String(w)} px wide, on the band and in Map only, every label is whole and a hidden one shows on hover and focus`, () => {
      width = w;
      const drawn = new Set<string>();
      for (const band of [true, false]) {
        for (const picked of [...EP_THREATS.map(({ id }) => id), null]) {
          mount(picked, band);
          const at = `${band ? "band" : "Map only"}, ${picked ?? "nothing picked"} at ${String(w)}`;
          const flows = [...host.querySelectorAll<SVGGElement>(".flow")];
          for (const flow of flows) {
            const id = flow.getAttribute("data-flow") ?? "";
            const what = `${at}: ${id}`;
            const label = flow.querySelector("text.flow-label");
            const text = label?.textContent ?? "";
            expect(text, what).not.toMatch(ELLIPSIS);
            expect(text, what).toBe(dataOf.get(id));
            drawn.add(id);
            if (label?.classList.contains("label-hidden") !== true) {
              continue;
            }
            // Hidden: a keyboard stop whose hover and focus show it whole.
            expect(flow.getAttribute("tabindex"), what).toBe("0");
            act(() => {
              flow.dispatchEvent(
                new MouseEvent("mouseover", {
                  bubbles: true,
                  relatedTarget: document.body,
                }),
              );
            });
            expect(host.querySelector(".flow-tip")?.textContent, what).toBe(
              dataOf.get(id),
            );
            act(() => {
              flow.dispatchEvent(
                new MouseEvent("mouseout", {
                  bubbles: true,
                  relatedTarget: document.body,
                }),
              );
            });
            expect(host.querySelector(".flow-tip"), what).toBeNull();
            act(() => {
              flow.focus();
            });
            expect(host.querySelector(".flow-tip")?.textContent, what).toBe(
              dataOf.get(id),
            );
            act(() => {
              flow.blur();
            });
          }
          for (const text of host.querySelectorAll(".flow-tip, svg text")) {
            expect(text.textContent, at).not.toMatch(ELLIPSIS);
          }
        }
      }
      // Map only draws every flow, so every label was checked.
      expect([...drawn].sort(), String(w)).toEqual([...dataOf.keys()].sort());
    });
  }
});

describe("the flow strip lists each part once", () => {
  it("puts a part that both feeds and reads the picked part in twoWay only", () => {
    const model =
      EP_MODEL_TWO_WAY.status === "ready" ? EP_MODEL_TWO_WAY.model : null;
    expect(model).not.toBeNull();
    if (model === null) {
      return;
    }
    expect(flowStripIds(model, "c5")).toEqual({
      upstream: ["c3", "c4", "c13"],
      twoWay: ["c6"],
      picked: "c5",
      downstream: [],
    });
    expect(flowStrip(model, "c5").twoWay).toEqual(["Enricher"]);
  });

  for (const w of [500, 1440]) {
    it(`at ${String(w)} px wide shows the two-way part once, left of the picked part, with a two-way arrow`, () => {
      width = w;
      mount(SEVEN, true, EP_MODEL_TWO_WAY);
      const strip = host.querySelector(".flow-strip");
      expect(strip).not.toBeNull();
      const text = (strip?.textContent ?? "").replace(/\s+/g, " ").trim();
      // Enricher once, on the left, the two-way arrow right before the
      // picked part.
      expect(text.split("Enricher")).toHaveLength(2);
      expect(text).toBe(
        "Collector, Partner webhook, On-call laptop → · Enricher ↔ Raw-events topic",
      );
      const names = [...(strip?.querySelectorAll(".flow-strip-part") ?? [])];
      const enricher = names.filter(
        (name) => name.getAttribute("data-part") === "c6",
      );
      expect(enricher).toHaveLength(1);
      const picked = strip?.querySelector('[aria-current="true"]');
      expect(picked?.textContent).toBe("Raw-events topic");
      expect(picked?.classList.contains("flow-strip-picked")).toBe(true);
      // Enricher comes before the picked part in the strip.
      const first = enricher[0];
      expect(
        first !== undefined &&
          picked != null &&
          (first.compareDocumentPosition(picked) &
            Node.DOCUMENT_POSITION_FOLLOWING) !==
            0,
      ).toBe(true);
      // Screen readers hear the two-way part as both feeding and reading.
      const arrow = enricher[0]?.parentElement?.nextElementSibling;
      expect(arrow?.getAttribute("role")).toBe("img");
      expect(arrow?.getAttribute("aria-label")).toBe("feeds and reads");
      expect(arrow?.textContent).toBe("↔");
      expect(arrow?.nextElementSibling).toBe(picked);
      // Open full map stays.
      expect(host.querySelector(".open-full-map")).not.toBeNull();
    });
  }

  it("draws only the two-way group when nothing only flows in", () => {
    const html = renderToStaticMarkup(
      <FlowStripView
        strip={{
          upstream: [],
          twoWay: ["Payment provider"],
          picked: "Refunds API",
          downstream: ["Ledger"],
        }}
      />,
    );
    expect(html.replace(/<[^>]+>/g, "")).toBe(
      "Payment provider ↔ Refunds API → Ledger",
    );
    expect(html).not.toContain("flow-strip-sep");
  });

  it("keeps the real sample's strip unchanged: it has no two-way part", () => {
    width = 500;
    mount(SEVEN, true);
    const text = (host.querySelector(".flow-strip")?.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim();
    expect(text).toBe(
      "Collector, Partner webhook, On-call laptop → Raw-events topic → Enricher",
    );
    expect(host.querySelector(".flow-strip")?.textContent).not.toContain("↔");
  });
});
