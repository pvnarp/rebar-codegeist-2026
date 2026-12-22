import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat, Sentence } from "../src/api/types";
import * as pageView from "../static/map/src/PageView";
import {
  PageView,
  moreLabel,
  nextUnplaced,
  rowLabel,
  tagLabel,
  unplacedText,
} from "../static/map/src/PageView";

// The bridge needs the Forge host; the page view never calls it.
vi.mock("@forge/bridge", () => ({ router: {} }));

// Quiet page PR 2: the page is one column with a gutter on its left. One
// severity tag per sentence, its worst threat (Severity tags PR 1, in
// place of a numbered pin); a neutral +N badge for the rest;
// a 1px neutral underline on cited sentences and a 2px severity one on
// the picked; no edge strip; and one line for threats with no sentence.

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

// s1 has three threats; page order is not worst first, so the tag must
// be t2's, the High one. s2 has one Critical. s3 is not cited.
// t5 and t6 quote sentences no longer on the page.
const threats = [
  threat("t1", "Session never expires", "Medium", ["s1"]),
  threat("t2", "Spoofed login token", "High", ["s1"]),
  threat("t3", "Token sent <b>in</b> the URL", "Low", ["s1"]),
  threat("t4", "Logs keep card numbers", "Critical", ["s2"]),
  threat("t5", "Old export link still works", "Medium", ["s9"]),
  threat("t6", "Admin password is shared", "High", ["s8"]),
];
const byId = new Map(threats.map((t) => [t.id, t]));
const get = (id: string): ReviewedThreat => {
  const found = byId.get(id);
  if (found === undefined) {
    throw new Error(`No ${id}`);
  }
  return found;
};

const sentences: Sentence[] = [
  { sid: "s1", text: "Users sign in with a token." },
  { sid: "s2", text: "Payments are logged." },
  { sid: "s3", text: "Exports are emailed." },
];

const props = (
  pickedId: string,
  onPick: (id: string) => void = () => undefined,
): Parameters<typeof PageView>[0] => {
  const picked = get(pickedId);
  return {
    rows: [
      { kind: "paragraph", sids: ["s1"] },
      { kind: "paragraph", sids: ["s2", "s3"] },
    ],
    sentences,
    pins: [["t1", "t2", "t3"], ["t4"]],
    unplaced: ["t5", "t6"],
    threatOf: byId,
    anchorOf: new Map([
      ["t1", "s1"],
      ["t2", "s1"],
      ["t3", "s1"],
      ["t4", "s2"],
    ]),
    citedBy: new Map([
      ["s1", get("t2")],
      ["s2", get("t4")],
    ]),
    picked,
    pickedSids: new Set(picked.source),
    onPick,
  };
};

const render = (pickedId: string): string =>
  renderToStaticMarkup(<PageView {...props(pickedId)} />);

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

/** Each page row's gutter markup, in order. */
const gutters = (html: string): string[] =>
  [...html.matchAll(/<div class="gutter">([\s\S]*?)<\/div>/g)].map(
    (match) => match[1] ?? "",
  );

/** The class list of sentence `sid` in the markup. */
const sentenceClasses = (html: string, sid: string): string[] =>
  (
    new RegExp(`<span id="sentence-${sid}" class="([^"]*)"`).exec(html)?.[1] ??
    ""
  ).split(" ");

/** styles.css with its comments taken out. */
const styles = (): string =>
  readFileSync(
    new URL("../static/map/src/styles.css", import.meta.url),
    "utf8",
  ).replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of the rule whose selector list is exactly `selector`. */
const rule = (css: string, selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    new RegExp(`(?:^|[{}])\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ""
  );
};

/** The last value of `property` in a rule: the one the browser uses. */
const last = (declarations: string, property: string): string =>
  [
    ...declarations.matchAll(
      new RegExp(`(?:^|;|\\s)${property}:\\s*([^;]+);`, "g"),
    ),
  ]
    .at(-1)?.[1]
    ?.trim() ?? "";

describe("the gutter", () => {
  it("has one severity tag per sentence, its worst threat, with no number", () => {
    const [first = "", second = ""] = gutters(render("t4"));
    expect(first.match(/class="gutter-tag"/g)).toHaveLength(1);
    expect(first).toContain(
      '<span class="sev-tag sev-tag-high" aria-hidden="true">HIGH</span>',
    );
    expect(second.match(/class="gutter-tag"/g)).toHaveLength(1);
    expect(second).toMatch(
      /class="sev-tag sev-tag-critical[^"]*"[^>]*>CRITICAL</,
    );
    // No pin glyph and no page-order number left in the gutter.
    for (const gutter of [first, second]) {
      expect(gutter).not.toContain("pin-glyph");
      expect(gutter).not.toMatch(/>\d+</);
    }
  });

  it("picks the tag's own threat on click", () => {
    const onPick = vi.fn();
    for (const tag of withClass(PageView(props("t4", onPick)), "gutter-tag")) {
      (tag.props.onClick as () => void)();
    }
    expect(onPick.mock.calls).toEqual([["t2"], ["t4"]]);
  });

  it("gives the tag and +N no native tooltip: the list shows on hover", () => {
    const [first = ""] = gutters(render("t4"));
    expect(first).not.toContain("title=");
  });

  it("adds a neutral +N badge only to a sentence with more than one threat", () => {
    const [first = "", second = ""] = gutters(render("t4"));
    expect(first.match(/class="gutter-more"/g)).toHaveLength(1);
    expect(first).toMatch(/class="gutter-more"[^>]*>\+2<\/button>/);
    expect(first).toContain('aria-haspopup="true" aria-expanded="false"');
    expect(second).not.toContain("gutter-more");
    // Neutral: the badge has no severity class of its own.
    expect(first).not.toMatch(/class="gutter-more[^"]*sev-/);
  });

  it("rings the tag when any of its sentence's threats is picked", () => {
    expect(gutters(render("t4"))[0]).not.toContain("picked");
    expect(gutters(render("t3"))[0]).toMatch(/sev-tag[^"]*picked/);
  });
});

describe("the gutter's screen reader labels (Severity tags PR 1)", () => {
  it("names the severity and title on the tag, and how many more", () => {
    const html = render("t4");
    expect(html).toContain(
      'aria-label="High threat: Spoofed login token, 2 more on this sentence"',
    );
    expect(html).toContain(
      'aria-label="Critical threat: Logs keep card numbers"',
    );
  });

  it("names the count on the +N badge", () => {
    expect(render("t4")).toContain(
      'aria-label="3 threats on this sentence, show list"',
    );
  });

  it("names no pin, number or sentence id on the tag or +N", () => {
    const labels = [
      ...gutters(render("t4"))
        .join("")
        .matchAll(/aria-label="([^"]*)"/g),
    ].map((match) => match[1] ?? "");
    expect(labels).toHaveLength(3);
    for (const label of labels) {
      expect(label).not.toMatch(/pin|Sentence s\d/i);
    }
    expect(gutters(render("t4")).join("")).not.toContain("aria-description");
  });

  it("reads one threat, two, a +N and a list row", () => {
    expect(tagLabel([get("t4")])).toBe(
      "Critical threat: Logs keep card numbers",
    );
    expect(tagLabel([get("t2"), get("t1")])).toBe(
      "High threat: Spoofed login token, 1 more on this sentence",
    );
    expect(moreLabel(2)).toBe("2 threats on this sentence, show list");
    expect(rowLabel(get("t1"))).toBe("Medium threat: Session never expires");
  });

  it("puts the gutter in the accessibility tree, with real buttons", () => {
    const html = render("t4");
    expect(html).not.toMatch(/class="gutter" aria-hidden/);
    expect(html).toMatch(/<button type="button" class="gutter-tag"/);
    expect(html).toMatch(/<button type="button" class="gutter-more"/);
  });
});

describe("the underlines", () => {
  it("marks cited sentences plainly and only the picked one in its severity", () => {
    const html = render("t4");
    expect(sentenceClasses(html, "s2")).toEqual([
      "sentence",
      "cite",
      "cite-critical",
      "picked",
    ]);
    expect(sentenceClasses(html, "s1")).toEqual(["sentence", "cite"]);
    expect(sentenceClasses(html, "s3")).toEqual(["sentence"]);
    // Picking a threat on s1 moves the color there, in its own severity.
    const other = render("t1");
    expect(sentenceClasses(other, "s1")).toEqual([
      "sentence",
      "cite",
      "cite-medium",
      "picked",
    ]);
    expect(sentenceClasses(other, "s2")).toEqual(["sentence", "cite"]);
  });

  it("draws a cited sentence 1px neutral and the picked one 2px in its severity", () => {
    const cite = rule(styles(), ".sentence.cite");
    expect(last(cite, "text-decoration-thickness")).toBe("1px");
    expect(last(cite, "text-decoration-color")).toBe(
      "var(--ds-border, #091e4224)",
    );
    expect(cite).not.toContain("--rebar-cite");
    const picked = rule(styles(), ".sentence.picked");
    expect(last(picked, "text-decoration-thickness")).toBe("2px");
    expect(last(picked, "text-decoration-color")).toBe("var(--rebar-cite)");
  });
});

describe("one column", () => {
  it("has no margin notes and no edge strip", () => {
    const html = render("t4");
    expect(html).not.toContain("margin");
    expect(html).not.toContain("minimap");
    expect(html).not.toContain("tick");
    expect(Object.keys(pageView)).not.toContain("Minimap");
    const review = readFileSync(
      new URL("../static/map/src/Review.tsx", import.meta.url),
      "utf8",
    );
    expect(review).not.toContain("Minimap");
    const css = styles();
    expect(css).not.toContain(".minimap");
    expect(css).not.toContain(".margin-note");
  });

  it("caps the page text at 680px with the gutter on its left", () => {
    // 96px since Severity tags PR 1, so CRITICAL and a +N fit (was 52px).
    expect(rule(styles(), ".page-row")).toMatch(
      /grid-template-columns:\s*96px minmax\(0, 680px\);/,
    );
  });
});

describe("threats with no sentence left on the page", () => {
  it("get one line under the page, as a button", () => {
    const html = render("t4");
    expect(html).toContain(
      '<button type="button" class="unplaced-open">2 threats have no sentence left on the page</button>',
    );
    expect(html).not.toContain("showing");
    expect(unplacedText(1)).toBe("1 threat has no sentence left on the page");
  });

  it("opens them in the panel one by one, then around again", () => {
    const opens = (pickedId: string): unknown[][] => {
      const onPick = vi.fn();
      const [line] = withClass(
        PageView(props(pickedId, onPick)),
        "unplaced-open",
      );
      (line?.props.onClick as () => void)();
      return onPick.mock.calls;
    };
    expect(opens("t4")).toEqual([["t5"]]);
    expect(opens("t5")).toEqual([["t6"]]);
    expect(opens("t6")).toEqual([["t5"]]);
    expect(nextUnplaced(["t5"], "t5")).toBe("t5");
    expect(nextUnplaced([], null)).toBeUndefined();
  });

  it("says which one is open", () => {
    expect(render("t6")).toContain("· showing 2 of 2");
  });
});
