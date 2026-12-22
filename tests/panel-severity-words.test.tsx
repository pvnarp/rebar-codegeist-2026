import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat, Sentence } from "../src/api/types";
import { PageView } from "../static/map/src/PageView";
import * as detail from "../static/map/src/ThreatDetail";
import {
  ThreatDetail,
  type DetailRow,
  type OtherThreat,
} from "../static/map/src/ThreatDetail";

// The bridge needs the Forge host; the panel only uses it on click.
vi.mock("@forge/bridge", () => ({ router: {} }));

// Severity tags PR 3: the panel, the 500 px card and the lists show a
// threat's severity word, never a pin number. Only "7 of 17" counts.

const threat = (
  id: string,
  title: string,
  severity: ReviewedThreat["severity"],
): ReviewedThreat => ({
  id,
  part: "Raw-events topic",
  stride: "T",
  title,
  attackStory: ["An attacker writes to the topic"],
  likelihood: { level: "medium", why: "Reachable" },
  impact: { level: "high", why: "Bad data" },
  severity,
  source: ["s1"],
  mitigation: "Sign each event",
  acceptanceCriteria: ["Unsigned events are dropped"],
  origin: "ai",
  quotes: ["Collectors write raw events to the topic."],
  review: {
    status: "draft",
    dismissReason: null,
    reviewedBy: null,
    reviewedAt: null,
  },
  current: true,
  story: null,
});

const picked = threat("t7", "Forged events poison the topic", "High");
const others: OtherThreat[] = [
  { id: "t8", title: "Topic grants write to everyone", severity: "Critical" },
  { id: "t9", title: "Replayed events count twice", severity: "Medium" },
  { id: "t10", title: "Topic fills and drops events", severity: "Low" },
];

const render = (
  card: boolean,
  openRows: ReadonlySet<DetailRow> = new Set(),
): string =>
  renderToStaticMarkup(
    <ThreatDetail
      card={card}
      threat={picked}
      part="Raw-events topic"
      canEdit
      busy={false}
      siteUrl={null}
      quoteRemoved={false}
      position="7 of 17"
      onStep={() => undefined}
      boundary="Acme cloud"
      sources={[{ sid: "s1", section: "Ingest", onPage: true }]}
      onShowInPage={() => undefined}
      others={others}
      onPick={() => undefined}
      dismissing={false}
      onDismissing={() => undefined}
      onReview={() => undefined}
      onEdit={() => undefined}
      onEditing={() => undefined}
      openRows={openRows}
    />,
  );

/** The markup of the first element with this class, through its close. */
const block = (html: string, tag: string, name: string): string => {
  const match = new RegExp(
    `<${tag} class="${name}"[^>]*>[\\s\\S]*?</${tag}>`,
  ).exec(html);
  expect(match, name).not.toBeNull();
  return match?.[0] ?? "";
};

/** The "Also on" rows: each button's label, classes inside and text. */
const rows = (html: string): string[] =>
  [
    ...block(html, "p", "others").matchAll(
      /<button type="button" class="other-threat"[^>]*>[\s\S]*?<\/button>/g,
    ),
  ].map(([row]) => row);

describe("the panel header", () => {
  const html = render(false);
  const head = block(html, "div", "detail-head");

  it("starts with the severity lozenge, then the STRIDE tag", () => {
    expect(head).toMatch(
      /^<div class="detail-head"><span class="severity severity-high">High<\/span><span class="stride"[^>]*>Tampering<\/span>/,
    );
  });

  it("shows no pin and no number", () => {
    expect(head).not.toContain("pin-glyph");
    expect(head).not.toMatch(/>\s*\d+\s*</);
    expect(html).not.toContain("pin-glyph");
  });

  it("keeps 7 of 17 with the previous and next buttons", () => {
    const nav = block(html, "div", "detail-nav");
    expect(nav).toContain(">7 of 17</span>");
    expect(nav).toContain('aria-label="Previous threat"');
    expect(nav).toContain('aria-label="Next threat"');
  });
});

describe.each([
  ["the 1440 panel", false, new Set<DetailRow>()],
  ["the 500 px card, details open", true, new Set<DetailRow>(["details"])],
])("Also on <part> in %s", (_, card, open) => {
  const html = render(card, open);

  it("starts each row with its severity tag, then the title", () => {
    expect(block(html, "p", "others")).toMatch(
      /^<p class="others">Also on Raw-events topic:/,
    );
    const found = rows(html).map((row) =>
      /<span class="sev-tag sev-tag-(\w+)" aria-hidden="true">(\w+)<\/span><span>([^<]*)<\/span><\/button>$/.exec(
        row.replace(/^<button[^>]*>/, ""),
      ),
    );
    expect(found.map((m) => m?.slice(1))).toEqual([
      ["critical", "CRITICAL", "Topic grants write to everyone"],
      ["medium", "MEDIUM", "Replayed events count twice"],
      ["low", "LOW", "Topic fills and drops events"],
    ]);
  });

  it("names each row by severity and title, with no pin number", () => {
    expect(
      rows(html).map((row) => /aria-label="([^"]*)"/.exec(row)?.[1]),
    ).toEqual([
      "Critical threat: Topic grants write to everyone",
      "Medium threat: Replayed events count twice",
      "Low threat: Topic fills and drops events",
    ]);
    const list = block(html, "p", "others");
    expect(list).not.toContain("Pin ");
    expect(list).not.toContain("pin-glyph");
    expect(list).not.toMatch(/\d/);
  });
});

describe("the 500 px card with its details closed", () => {
  it("shows the lozenge and no number, with Also on in the closed details", () => {
    const html = render(true);
    expect(block(html, "div", "detail-head")).toContain(
      '<span class="severity severity-high">High</span>',
    );
    expect(html).not.toContain("pin-glyph");
    // The Also on rows wait inside the closed details, still tagged.
    expect(html).toMatch(
      /<div id="card-details" class="card-details" hidden="">[\s\S]*<p class="others">/,
    );
    expect(html).toContain(">7 of 17</span>");
  });
});

describe("the gutter's threat list", () => {
  const two = [
    picked,
    { ...threat("t8", "Topic grants write to everyone", "Critical") },
  ];
  const sentences: Sentence[] = [
    { sid: "s12", text: "Collectors write raw events to the topic." },
  ];
  const html = renderToStaticMarkup(
    <PageView
      rows={[{ kind: "paragraph", sids: ["s12"] }]}
      sentences={sentences}
      pins={[["t8", "t7"]]}
      unplaced={[]}
      threatOf={new Map(two.map((t) => [t.id, t]))}
      anchorOf={new Map(two.map((t) => [t.id, "s12"]))}
      citedBy={new Map([["s12", two[1] ?? picked]])}
      picked={picked}
      pickedSids={new Set(["s12"])}
      onPick={() => undefined}
      listSid="s12"
      onList={() => undefined}
    />,
  );

  it("is named without the sentence id", () => {
    expect(html).toContain(
      'class="count-list" aria-label="Threats on this sentence"',
    );
    expect(html).not.toContain("Threats on sentence");
    expect(html).not.toMatch(/aria-label="[^"]*s12/);
  });
});

describe("no pin numbers left in the review's code", () => {
  const dir = join(__dirname, "../static/map/src");
  const sources = readdirSync(dir)
    .filter((name) => /\.(tsx?|css)$/.test(name))
    .map((name) => [name, readFileSync(join(dir, name), "utf8")] as const);

  it("has no PinGlyph, numberOf or pin-glyph anywhere", () => {
    expect("PinGlyph" in detail).toBe(false);
    for (const [name, text] of sources) {
      expect(text, name).not.toMatch(/PinGlyph|numberOf|pin-glyph/);
    }
  });

  it("styles the Also on row only with --ds- tokens", () => {
    const css = readFileSync(join(dir, "styles.css"), "utf8");
    const rule = /\.other-threat \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).not.toBe("");
    for (const [, value] of rule.matchAll(/var\((--[\w-]+)/g)) {
      expect(value).toMatch(/^--ds-/);
    }
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b(?![^(]*\))/i);
  });
});
