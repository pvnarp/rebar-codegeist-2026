import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import type { SavedSystemModel, SystemModel } from "../src/extract/model";
import { ThreatMap } from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

const css = readFileSync("static/map/src/styles.css", "utf8");

/** The body of the first block that opens with exactly `head`. */
function block(source: string, head: string): string {
  const at = source.indexOf(`\n${head} {`);
  expect(at, head).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{", at);
  let depth = 1;
  let index = open + 1;
  while (depth > 0 && index < source.length) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    index += 1;
  }
  return source.slice(open + 1, index - 1);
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

const component = (
  id: string,
  name: string,
): SystemModel["components"][number] => ({
  id,
  name,
  kind: "process",
  boundary: null,
  source: [],
});

const model: SavedSystemModel = {
  status: "ready",
  textHash: "h",
  message: null,
  model: {
    components: [component("c1", "Website"), component("c2", "Refunds API")],
    flows: [
      {
        id: "f1",
        from: "c1",
        to: "c2",
        data: "Refund request",
        crossesBoundary: false,
        source: [],
      },
    ],
    boundaries: [],
    assumptions: [],
  },
};

const threats = [threat("t1", "Website"), threat("t2", "Refunds API")];

const render = (band: boolean, pickedThreatId: string | null): string =>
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
    />,
  );

/** How many band-fade groups the drawing has. */
const fades = (html: string): number =>
  html.match(/<g class="band-fade">/g)?.length ?? 0;

describe("band fade between threats", () => {
  it("wraps the band's drawing in one fade group, picked or not", () => {
    expect(fades(render(true, "t1"))).toBe(1);
    expect(fades(render(true, null))).toBe(1);
  });

  it("gives Map only no fade", () => {
    expect(render(false, "t1")).not.toContain("band-fade");
    expect(render(false, null)).not.toContain("band-fade");
  });

  it("fades for 150 ms with no fill mode, so the drawing never stays hidden", () => {
    const rule = block(css, ".band-fade");
    expect(rule).toMatch(/animation:\s*rebar-band-fade 150ms ease-out;/);
    expect(rule).not.toMatch(/forwards|both|backwards|delay/);
  });

  it("animates opacity only, from 0 to 1", () => {
    const frames = block(css, "@keyframes rebar-band-fade");
    const properties = [...frames.matchAll(/([a-z-]+)\s*:/g)].map(
      ([, name]) => name,
    );
    expect(new Set(properties)).toEqual(new Set(["opacity"]));
    expect(frames).toMatch(/from\s*{\s*opacity:\s*0;/);
    expect(frames).toMatch(/to\s*{\s*opacity:\s*1;/);
  });

  it("turns the fade off when the user prefers reduced motion", () => {
    const queries = css.split("@media (prefers-reduced-motion: reduce)");
    const off = queries
      .slice(1)
      .some((after) =>
        /^\s*{\s*\.band-fade\s*{\s*animation:\s*none;/.test(after),
      );
    expect(off).toBe(true);
  });

  it("styles band-fade only in its own rule and the reduced-motion override", () => {
    const fadeRules = [...css.matchAll(/\n([^\n{}@]*\bband-fade[^\n{}]*)\{/g)]
      .map(([, selector = ""]) => selector.trim())
      .filter((selector) => !selector.startsWith("@"));
    expect(fadeRules).toEqual([".band-fade", ".band-fade"]);
  });
});
