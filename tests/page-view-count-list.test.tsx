import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat, Sentence } from "../src/api/types";
import { closesList, reviewKey, type KeyLike } from "../static/map/src/keys";
import { PageView, countListId } from "../static/map/src/PageView";

// The bridge needs the Forge host; the page view never calls it.
vi.mock("@forge/bridge", () => ({ router: {} }));

const threat = (
  id: string,
  title: string,
  severity: ReviewedThreat["severity"],
  source: string[],
): ReviewedThreat => ({
  id,
  part: "Login",
  stride: "S",
  title,
  attackStory: ["An attacker acts"],
  likelihood: { level: "medium", why: "Likely" },
  impact: { level: "high", why: "Bad" },
  severity,
  source,
  mitigation: "Fix it",
  acceptanceCriteria: ["It is fixed"],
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

// s1 has three threats, worst first; s2 has two; s3 has one. Each
// sentence shows one pin, with a +N badge when it has more. The third
// title carries markup, which must reach the page as text.
const spoofed = threat("t1", "Spoofed login token", "High", ["s1"]);
const threats = [
  spoofed,
  threat("t2", "Session never expires", "Medium", ["s1"]),
  threat("t3", '<img src=x onerror="alert(1)"> in the URL', "Low", ["s1"]),
  threat("t4", "Logs keep card numbers", "Critical", ["s2"]),
  threat("t5", "Card numbers in backups", "High", ["s2"]),
  threat("t6", "Old export link still works", "Medium", ["s3"]),
];
const byId = new Map(threats.map((t) => [t.id, t]));

const sentences: Sentence[] = [
  { sid: "s1", text: "Users sign in with a token." },
  { sid: "s2", text: "Payments are logged." },
  { sid: "s3", text: "Exports are emailed." },
];

const props = (
  pickedId: string,
  listSid: string | null,
  onPick: (id: string) => void = () => undefined,
  onList: (sid: string | null) => void = () => undefined,
): Parameters<typeof PageView>[0] => {
  const picked = byId.get(pickedId) ?? null;
  return {
    rows: [
      { kind: "paragraph", sids: ["s1"] },
      { kind: "paragraph", sids: ["s2", "s3"] },
    ],
    sentences,
    pins: [
      ["t1", "t2", "t3"],
      ["t4", "t5", "t6"],
    ],
    unplaced: [],
    threatOf: byId,
    anchorOf: new Map(threats.map((t) => [t.id, t.source[0] ?? ""])),
    citedBy: new Map([
      ["s1", spoofed],
      ["s2", byId.get("t4") ?? spoofed],
      ["s3", byId.get("t6") ?? spoofed],
    ]),
    picked,
    pickedSids: new Set(picked?.source ?? []),
    onPick,
    listSid,
    onList,
  };
};

/** Every element in a tree, with function components expanded. */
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

/** The elements whose class list holds `name`. */
const withClass = (
  tree: ReactElement,
  name: string,
): ReactElement<Record<string, unknown>>[] =>
  [...walk(tree)].filter(
    ({ props: p }) =>
      typeof p.className === "string" && p.className.split(" ").includes(name),
  );

const click = (element: ReactElement<Record<string, unknown>>): void => {
  (element.props.onClick as () => void)();
};

describe("the +N badge's threat list", () => {
  it("is closed until the badge is used", () => {
    const html = renderToStaticMarkup(<PageView {...props("t4", null)} />);
    expect(html).not.toContain("count-list");
    expect(html).toContain('aria-expanded="false"');
  });

  it("opens on the +N badge, leaving the pick to the pin beside it", () => {
    const onPick = vi.fn();
    const onList = vi.fn();
    const [badge] = withClass(
      PageView(props("t4", null, onPick, onList)),
      "gutter-more",
    );
    expect(badge).toBeDefined();
    if (badge !== undefined) {
      click(badge);
    }
    expect(onPick).not.toHaveBeenCalled();
    expect(onList.mock.calls).toEqual([["s1"]]);
  });

  it("opens as a popover anchored to its badge", () => {
    const html = renderToStaticMarkup(<PageView {...props("t2", "s1")} />);
    expect(html).toMatch(
      /<span class="gutter-group">[\s\S]*?<button type="button" class="gutter-more"[^>]*>\+2<\/button><ul id="count-list-s1" class="count-list"/,
    );
    const css = readFileSync(
      new URL("../static/map/src/styles.css", import.meta.url),
      "utf8",
    );
    const at = (selector: string): string => {
      const start = css.indexOf(`\n${selector} {`);
      return start === -1 ? "" : css.slice(start, css.indexOf("}", start));
    };
    expect(at(".gutter-group")).toContain("position: relative;");
    expect(at(".count-list")).toContain("position: absolute;");
    // A press on the badge or in the list does not count as pressing away.
    const review = readFileSync(
      new URL("../static/map/src/Review.tsx", import.meta.url),
      "utf8",
    );
    expect(review).toContain('closest(".count-list, .gutter-more")');
  });

  it("lists each threat with its severity tag and title, no number, as buttons", () => {
    const html = renderToStaticMarkup(<PageView {...props("t2", "s1")} />);
    const list =
      /<ul id="count-list-s1" class="count-list"[^>]*>([\s\S]*?)<\/ul>/.exec(
        html,
      )?.[1] ?? "";
    const entries = [
      ...list.matchAll(/<button type="button"[\s\S]*?<\/button>/g),
    ];
    expect(entries).toHaveLength(3);
    expect(entries[0]?.[0]).toContain(
      'aria-label="High threat: Spoofed login token"',
    );
    expect(entries[0]?.[0]).toContain(
      '<span class="sev-tag sev-tag-high" aria-hidden="true">HIGH</span>',
    );
    expect(entries[0]?.[0]).toContain(">Spoofed login token</span>");
    // The picked one is marked.
    expect(entries[1]?.[0]).toContain('aria-current="true"');
    expect(entries[1]?.[0]).toContain(">MEDIUM</span>");
    expect(entries[2]?.[0]).toContain(">LOW</span>");
    // No pin glyph and no number anywhere in the list.
    expect(list).not.toContain("pin-glyph");
    expect(list).not.toMatch(/>\d+</);
    // The badge says it is open and which list it opens.
    expect(html).toContain(
      `aria-expanded="true" aria-controls="${countListId("s1")}"`,
    );
  });

  it("draws titles as text, never as markup", () => {
    const html = renderToStaticMarkup(<PageView {...props("t1", "s1")} />);
    expect(html).not.toContain("<img");
    expect(html).toContain(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt; in the URL",
    );
  });

  it("picks each entry's own threat and closes the list", () => {
    const onPick = vi.fn();
    const onList = vi.fn();
    const entries = withClass(
      PageView(props("t1", "s1", onPick, onList)),
      "count-entry",
    );
    expect(entries).toHaveLength(3);
    for (const entry of entries) {
      click(entry);
    }
    expect(onPick.mock.calls).toEqual([["t1"], ["t2"], ["t3"]]);
    expect(onList.mock.calls).toEqual([[null], [null], [null]]);
  });

  it("closes on the open badge without picking again", () => {
    const onPick = vi.fn();
    const onList = vi.fn();
    const [badge] = withClass(
      PageView(props("t2", "s1", onPick, onList)),
      "gutter-more",
    );
    if (badge !== undefined) {
      click(badge);
    }
    expect(onPick).not.toHaveBeenCalled();
    expect(onList.mock.calls).toEqual([[null]]);
  });

  it("closes on Escape alone, and leaves the review keys as they were", () => {
    const key = (
      k: string,
      mods: Partial<Record<"altKey" | "ctrlKey" | "metaKey", boolean>> = {},
    ): KeyLike => ({
      key: k,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      target: null,
      ...mods,
    });
    expect(closesList(key("Escape"))).toBe(true);
    expect(closesList(key("Escape", { metaKey: true }))).toBe(false);
    expect(closesList(key("j"))).toBe(false);
    expect(reviewKey(key("Escape"))).toBeNull();
    expect(reviewKey(key("j"))).toBe("next");
  });

  it("has no badge and no list for a sentence with one threat", () => {
    const html = renderToStaticMarkup(<PageView {...props("t4", "s3")} />);
    expect(html).not.toContain("count-list");
    // s1 reads +2 and s2 +1; s3 has none.
    expect(
      [...html.matchAll(/class="gutter-more"[^>]*>([^<]*)</g)].map(
        (match) => match[1],
      ),
    ).toEqual(["+2", "+1"]);
    const onList = vi.fn();
    const tree = PageView(props("t4", null, () => undefined, onList));
    for (const pin of withClass(tree, "gutter-tag")) {
      click(pin);
      expect(pin.props["aria-expanded"]).toBeUndefined();
    }
    expect(onList).not.toHaveBeenCalled();
  });
});
