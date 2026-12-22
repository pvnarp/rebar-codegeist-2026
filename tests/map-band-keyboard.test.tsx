import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import type { SavedSystemModel } from "../src/extract/model";
import { layoutToFit, placeThreats } from "../static/map/src/map";
import {
  Drawing,
  MoreBadge,
  ThreatMap,
  nextOnPart,
} from "../static/map/src/ThreatMap";

// The bridge needs the Forge host; the map never calls it here.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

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
const t1 = threat("t1", "Website");
const t2 = threat("t2", "Raw-events topic");
const t3 = threat("t3", "Raw-events topic");
const t4 = threat("t4", "Raw-events topic");
const threats = [t1, t2, t3, t4];

/** Every element in a tree, with hook-free function components expanded. */
function* walk(
  node: ReactNode,
): Generator<ReactElement<Record<string, unknown>>> {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) {
      yield* walk(child);
    }
    return;
  }
  if (!isValidElement<Record<string, unknown>>(node)) {
    return;
  }
  if (typeof node.type === "function") {
    yield* walk((node.type as (p: unknown) => ReactNode)(node.props));
    return;
  }
  yield node;
  yield* walk(node.props.children as ReactNode);
}

/**
 * The band's drawing with `pickedId` picked and `shown` the threats the
 * Show filter lets through, as ThreatMap hands it over; returns each
 * "+N" badge by its part's name, and the spy its picks go to.
 */
function band(
  pickedId: string | null,
  shown: readonly ReviewedThreat[] = threats,
): {
  badges: Map<string, ReactElement<Record<string, unknown>>>;
  onPickMore: ReturnType<typeof vi.fn>;
} {
  const placement = placeThreats(model.model, threats);
  const layout = layoutToFit(placement, 3.4);
  const picked = threats.find(({ id }) => id === pickedId) ?? null;
  const pinsOf = new Map<string, ReviewedThreat[]>();
  const countOf = new Map<string, number>();
  for (const one of shown) {
    const node = placement.nodeOf.get(one.id) ?? "";
    pinsOf.set(node, [...(pinsOf.get(node) ?? []), one]);
    if (one.id !== pickedId) {
      countOf.set(node, (countOf.get(node) ?? 0) + 1);
    }
  }
  const onPickMore = vi.fn();
  const nameOf = new Map(layout.boxes.map(({ id, name }) => [id, name]));
  const badges = new Map(
    [
      ...walk(
        <Drawing
          layout={layout}
          pinsOf={pinsOf}
          picked={picked}
          pickedNode={
            picked === null ? null : (placement.nodeOf.get(picked.id) ?? null)
          }
          touching={new Set()}
          added={placement.added}
          changed={undefined}
          onPickThreat={() => undefined}
          chips={undefined}
          band={countOf}
          onPickMore={onPickMore}
        />,
      ),
    ]
      .filter(({ props }) => props.className === "more-badge")
      .map((badge) => [
        nameOf.get(badge.props["data-part"] as string) ?? "",
        badge,
      ]),
  );
  return { badges, onPickMore };
}

/** Presses `key` on a badge; returns whether the press was taken. */
function press(
  badge: ReactElement<Record<string, unknown>> | undefined,
  key: string,
): boolean {
  const preventDefault = vi.fn();
  (badge?.props.onKeyDown as (event: unknown) => void)({
    key,
    preventDefault,
  });
  return preventDefault.mock.calls.length > 0;
}

const renderBand = (
  pickedThreatId: string | null,
  shown: readonly ReviewedThreat[] = threats,
  band = true,
): string =>
  renderToStaticMarkup(
    <ThreatMap
      model={model}
      threats={threats}
      pinned={shown}
      pickedThreatId={pickedThreatId}
      onPickSection={null}
      onPickThreat={() => undefined}
      aspect={band ? 3.4 : 1.6}
      band={band}
      onOpenFullMap={() => undefined}
    />,
  );

describe("nextOnPart", () => {
  it("takes the part's threat after the picked one, in review order", () => {
    expect(nextOnPart([t2, t3, t4], "t2")?.id).toBe("t3");
    expect(nextOnPart([t2, t3, t4], "t3")?.id).toBe("t4");
  });

  it("wraps from the part's last threat to its first", () => {
    expect(nextOnPart([t2, t3, t4], "t4")?.id).toBe("t2");
  });

  it("takes the part's first threat when the picked one is elsewhere or none is", () => {
    expect(nextOnPart([t2, t3, t4], "t1")?.id).toBe("t2");
    expect(nextOnPart([t2, t3, t4], null)?.id).toBe("t2");
    expect(nextOnPart([], "t1")).toBeUndefined();
  });
});

describe("the band +N as a keyboard stop", () => {
  it("is a focusable button named with its count and part", () => {
    const html = renderBand("t1");
    expect(html).toContain(
      '<g class="more-badge" role="button" tabindex="0" aria-label="3 more threats on Raw-events topic"',
    );
    // The picked part shows its severity chip in place of its "+N".
    expect(renderBand("t2")).toContain(
      '<g class="part-chip picked" role="button" tabindex="0" aria-label="Raw-events topic: 3 threats, 3 high"',
    );
    expect(renderBand("t2")).not.toContain("more threats on Raw-events topic");
    expect(renderBand("t2")).toContain(
      'role="button" tabindex="0" aria-label="1 more threat on Website"',
    );
    expect(html).not.toContain('class="more-badge" role="img"');
  });

  it("leaves the picked part one keyboard stop, its chip, in drawing order", () => {
    const html = renderBand("t2");
    const website = html.indexOf('aria-label="1 more threat on Website"');
    const chip = html.indexOf('aria-label="Raw-events topic: 3 threats');
    expect(website).toBeGreaterThanOrEqual(0);
    // Parts draw in layout order: Website's "+N", then the picked chip.
    expect(chip).toBeGreaterThan(website);
    expect(html.match(/tabindex="0"/g)).toHaveLength(2);
    // No stop on the band sets its own order.
    expect(html).not.toMatch(/tabindex="[1-9]/);
  });

  it("picks the next shown threat on its part with Enter, Space or a click", () => {
    const { badges, onPickMore } = band("t2");
    const badge = badges.get("Raw-events topic");
    expect(press(badge, "Enter")).toBe(true);
    expect(onPickMore).toHaveBeenLastCalledWith(
      "t3",
      badge?.props["data-part"],
    );
    expect(press(band("t3").badges.get("Raw-events topic"), " ")).toBe(true);
    const third = band("t3");
    (third.badges.get("Raw-events topic")?.props.onClick as () => void)();
    expect(third.onPickMore).toHaveBeenLastCalledWith(
      "t4",
      third.badges.get("Raw-events topic")?.props["data-part"],
    );
  });

  it("wraps on its part, and takes the first when the picked threat is elsewhere", () => {
    const last = band("t4");
    press(last.badges.get("Raw-events topic"), "Enter");
    expect(last.onPickMore).toHaveBeenLastCalledWith("t2", expect.any(String));
    const elsewhere = band("t1");
    press(elsewhere.badges.get("Raw-events topic"), " ");
    expect(elsewhere.onPickMore).toHaveBeenLastCalledWith(
      "t2",
      expect.any(String),
    );
    const none = band(null);
    press(none.badges.get("Website"), "Enter");
    expect(none.onPickMore).toHaveBeenLastCalledWith("t1", expect.any(String));
  });

  it("skips threats the Show filter hides", () => {
    // The filter hides t3: from t2 the next shown one is t4.
    const { badges, onPickMore } = band("t2", [t1, t2, t4]);
    press(badges.get("Raw-events topic"), "Enter");
    expect(onPickMore).toHaveBeenLastCalledWith("t4", expect.any(String));
  });

  it("takes no other key", () => {
    const { badges, onPickMore } = band("t2");
    expect(press(badges.get("Raw-events topic"), "a")).toBe(false);
    expect(press(badges.get("Raw-events topic"), "Tab")).toBe(false);
    expect(onPickMore).not.toHaveBeenCalled();
  });

  it("calls its pick on Enter and Space as a button", () => {
    const onPick = vi.fn();
    const [badge] = [
      ...walk(
        <MoreBadge
          count={2}
          part="c2"
          label="2 more threats on Raw-events topic"
          right={100}
          y={10}
          onPick={onPick}
        />,
      ),
    ];
    expect(badge?.props.role).toBe("button");
    expect(badge?.props.tabIndex).toBe(0);
    press(badge, "Enter");
    press(badge, " ");
    (badge?.props.onClick as () => void)();
    expect(onPick).toHaveBeenCalledTimes(3);
  });

  it("shows a focus ring in design tokens only", () => {
    expect(rule(".map .more-badge:focus")).toMatch(/outline: none;/);
    const ring = rule(".map .more-badge:focus-visible rect");
    expect(ring).toMatch(/stroke: var\(--ds-border-focused, #388bff\);/);
    expect(ring).toMatch(/stroke-width: 3;/);
    // Every color in the ring comes from a --ds token.
    expect(ring.replace(/var\(--ds-[a-z-]+, #[0-9a-f]+\)/g, "")).not.toMatch(
      /#[0-9a-f]{3,8}|rgb/,
    );
  });

  it("leaves Map only's overflow +N as text, with no button", () => {
    const html = renderBand("t2", threats, false);
    expect(html).not.toContain("more-badge");
    expect(html).not.toContain("more threat");
  });
});
