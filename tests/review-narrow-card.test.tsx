import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat, Sentence } from "../src/api/types";
import type { GraphView } from "../src/graph/page-context";
import { PageView } from "../static/map/src/PageView";
import {
  ThreatDetail,
  toggleRow,
  type DetailRow,
  type QuoteSource,
} from "../static/map/src/ThreatDetail";

// The bridge needs the Forge host; nothing here calls it.
vi.mock("@forge/bridge", () => ({
  router: {},
  view: {},
  makeInvoke: vi.fn(),
}));

// At 500 px wide the open threat is a card right under its sentence:
// tags, title, why it matters, Accept and Dismiss, then "Fix and details",
// which opens the rest in place. There is no panel below the page.

const threat = (change: Partial<ReviewedThreat> = {}): ReviewedThreat => ({
  id: "t1",
  part: "Refunds API",
  stride: "D",
  title: "Refund requests can flood the queue",
  attackStory: ["An attacker sends many", "The queue fills"],
  likelihood: { level: "medium", why: "Reachable from the internet" },
  impact: { level: "high", why: "Money leaves the company" },
  severity: "Medium",
  source: ["s2"],
  mitigation: "Rate limit the endpoint",
  acceptanceCriteria: ["Requests over the limit get 429"],
  origin: "ai",
  quotes: ["The Refunds API saves a pending refund."],
  review: {
    status: "draft",
    dismissReason: null,
    reviewedBy: null,
    reviewedAt: null,
  },
  current: true,
  story: null,
  ...change,
});

const owners: GraphView = {
  kind: "found",
  people: [
    { accountId: "a1", name: "Alex Rivera" },
    { accountId: "a2", name: "Sam Lee" },
  ],
};

const card = (
  options: {
    threat?: ReviewedThreat;
    openRows?: ReadonlySet<DetailRow>;
    dismissing?: boolean;
    onToggleRow?: (row: DetailRow) => void;
    sources?: QuoteSource[];
    card?: boolean;
  } = {},
): string =>
  renderToStaticMarkup(
    <ThreatDetail
      card={options.card ?? true}
      threat={options.threat ?? threat()}
      part="Refunds API"
      canEdit
      busy={false}
      siteUrl={null}
      quoteRemoved={false}
      position="8 of 17"
      onStep={() => undefined}
      boundary="Acme cloud"
      sources={
        options.sources ?? [
          { sid: "s2", section: "How a refund works", onPage: true },
        ]
      }
      onShowInPage={() => undefined}
      others={[]}
      onPick={() => undefined}
      dismissing={options.dismissing ?? false}
      onDismissing={() => undefined}
      onReview={() => undefined}
      onEdit={() => undefined}
      onEditing={() => undefined}
      owners={owners}
      openRows={options.openRows ?? new Set()}
      onToggleRow={options.onToggleRow}
    />,
  );

/** Where each text first shows in the markup, failing when it's missing. */
const at = (html: string, text: string): number => {
  const index = html.indexOf(text);
  expect(index, text).toBeGreaterThanOrEqual(0);
  return index;
};

/** The card's closed-by-default part, from its opening tag to its end. */
const details = (html: string): string => {
  const start = at(html, 'id="card-details"');
  return html.slice(
    html.lastIndexOf("<div", start),
    html.lastIndexOf("</div>"),
  );
};

describe("the open threat as a card on a small screen", () => {
  it("runs tags, title, why it matters, Accept, Dismiss, then Fix and details", () => {
    const html = card();
    const order = [
      ">Medium</span>",
      ">Denial of service</span>",
      ">AI draft</span>",
      'id="detail-title"',
      ">Why it matters</h4>",
      "Money leaves the company",
      ">Accept</button>",
      ">Dismiss</button>",
      ">Fix and details</button>",
    ].map((text) => at(html, text));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toContain('class="detail threat-card status-draft"');
  });

  it("is not the panel: no sticky decision bar and no scroll box", () => {
    const html = card();
    expect(html).not.toContain("detail-bar");
    expect(html).not.toContain("detail-scroll");
  });

  it("keeps Fix and details closed until opened", () => {
    const html = card();
    expect(html).toMatch(
      /<button type="button" class="card-details-toggle" aria-expanded="false" aria-controls="card-details">Fix and details<\/button>/,
    );
    expect(html).toMatch(
      /<div id="card-details" class="card-details" hidden="">/,
    );
  });

  it("opens the rest in place: the part line, quote, Fix, rows and Edit", () => {
    const html = card({ openRows: new Set<DetailRow>(["details"]) });
    expect(html).toContain('aria-expanded="true" aria-controls="card-details"');
    expect(html).toMatch(/<div id="card-details" class="card-details">/);
    const rest = details(html);
    const order = [
      "Refunds API inside Acme cloud · likelihood medium, impact high",
      "The Refunds API saves a pending refund.",
      ">Fix</h4>",
      "Rate limit the endpoint",
      ">How it goes wrong</span>",
      ">Done when</span>",
      ">Page owners</span>",
      ">Edit this threat</button>",
    ].map((text) => at(rest, text));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // What the card shows up front is not repeated inside.
    expect(rest).not.toContain("Why it matters");
    expect(rest).not.toContain(">Accept</button>");
    expect(rest).not.toContain("Show in page");
  });

  it("has Show in page on the card itself, one tap, with the details closed", () => {
    const html = card();
    expect(html).toMatch(
      /<div id="card-details" class="card-details" hidden="">/,
    );
    const show = at(
      html,
      '<button type="button" class="card-show">Show in page</button>',
    );
    // After the decision, beside Fix and details, and outside the details.
    expect(show).toBeGreaterThan(at(html, ">Dismiss</button>"));
    expect(show).toBeGreaterThan(at(html, ">Fix and details</button>"));
    expect(show).toBeLessThan(at(html, 'id="card-details"'));
    expect(html.match(/Show in page/g)).toHaveLength(1);
  });

  it("keeps Show in page in one place when Fix and details is open", () => {
    const html = card({ openRows: new Set<DetailRow>(["details"]) });
    expect(html.match(/Show in page/g)).toHaveLength(1);
    // The quote still says where its sentence is.
    expect(details(html)).toContain("s2 in How a refund works");
  });

  it("has no Show in page when no quoted sentence is left on the page", () => {
    const html = card({
      openRows: new Set<DetailRow>(["details"]),
      sources: [{ sid: "s2", section: "How a refund works", onPage: false }],
    });
    expect(html).not.toContain("Show in page");
    expect(html).toContain("no longer on the page as quoted");
  });

  it("leaves the wide panel's Show in page under its quote", () => {
    const html = card({ card: false });
    expect(html).not.toContain("card-show");
    expect(html.match(/Show in page/g)).toHaveLength(1);
    expect(at(html, ">Show in page</button>")).toBeGreaterThan(
      at(html, "s2 in How a refund works"),
    );
  });

  it("opens and closes with the review's own open rows, so it stays open", () => {
    const opened = toggleRow(new Set(), "details");
    expect(opened.has("details")).toBe(true);
    expect(toggleRow(opened, "details").has("details")).toBe(false);
    // Opening it leaves the panel rows as they were.
    const rows = toggleRow(new Set<DetailRow>(["owners"]), "details");
    expect([...rows].sort()).toEqual(["details", "owners"]);
  });

  it("keeps the Teamwork Graph owners in their row inside the details", () => {
    const html = card({
      openRows: new Set<DetailRow>(["details", "owners"]),
    });
    const rest = details(html);
    expect(rest).toContain(">2 people</span>");
    expect(rest).toContain("Alex Rivera");
    expect(rest).toContain("Sam Lee");
  });

  it("asks for a reason when Dismiss is pressed", () => {
    const html = card({ dismissing: true });
    expect(html).toContain("Why dismiss it?");
    expect(html).not.toContain(">Accept</button>");
    expect(at(html, "Why dismiss it?")).toBeLessThan(
      at(html, ">Fix and details</button>"),
    );
  });

  it("keeps 8 of 17 with previous and next beside the decision", () => {
    const html = card();
    const bar = html.slice(
      at(html, 'class="card-bar"'),
      at(html, 'class="card-details-toggle"'),
    );
    expect(bar).toContain("8 of 17");
    expect(bar).toContain('aria-label="Previous threat"');
    expect(bar).toContain('aria-label="Next threat"');
  });

  it("shows the status and Reopen once decided", () => {
    const html = card({
      threat: threat({
        review: {
          status: "accepted",
          dismissReason: null,
          reviewedBy: null,
          reviewedAt: null,
        },
      }),
    });
    expect(html).toContain(">Reopen</button>");
    expect(html).toContain(">Accepted</span>");
    expect(html).toContain(">Fix and details</button>");
  });
});

describe("the card's place on the page", () => {
  const picked = threat();
  const gone = threat({ id: "t2", source: ["s9"], title: "Gone" });
  const sentences: Sentence[] = [
    { sid: "s1", text: "Customers ask for refunds." },
    { sid: "s2", text: "The Refunds API saves a pending refund." },
    { sid: "s3", text: "A worker pays it out." },
  ];
  const page = (open: ReviewedThreat | null, cardMarkup: boolean): string =>
    renderToStaticMarkup(
      <PageView
        rows={[
          { kind: "paragraph", sids: ["s1"] },
          { kind: "paragraph", sids: ["s2"] },
          { kind: "paragraph", sids: ["s3"] },
        ]}
        sentences={sentences}
        pins={[[], ["t1"], []]}
        unplaced={["t2"]}
        threatOf={
          new Map([
            ["t1", picked],
            ["t2", gone],
          ])
        }
        anchorOf={new Map([["t1", "s2"]])}
        citedBy={new Map([["s2", picked]])}
        picked={open}
        pickedSids={new Set(open === picked ? ["s2"] : [])}
        onPick={() => undefined}
        card={cardMarkup ? <p className="the-card">card</p> : null}
      />,
    );

  it("sits right under its sentence's row, before the next row", () => {
    const html = page(picked, true);
    const sentence = at(html, 'id="sentence-s2"');
    const cardAt = at(html, 'class="page-row row-card"');
    expect(cardAt).toBeGreaterThan(sentence);
    expect(cardAt).toBeLessThan(at(html, 'id="sentence-s3"'));
    expect(html).toContain('<div class="page-card"><p class="the-card">');
    expect(html.match(/row-card/g)).toHaveLength(1);
  });

  it("goes under the page when its threat has no sentence left", () => {
    const html = page(gone, true);
    expect(at(html, 'class="page-row row-card"')).toBeGreaterThan(
      at(html, "1 threat has no sentence left on the page"),
    );
  });

  it("is not drawn on a wide screen, where the panel shows it", () => {
    expect(page(picked, false)).not.toContain("row-card");
  });
});

describe("the review at 500 px", () => {
  const review = readFileSync("static/map/src/Review.tsx", "utf8");
  const css = readFileSync("static/map/src/styles.css", "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  /** The body of the `@media (max-width: Npx)` block for the review. */
  const block = (width: number): string => {
    const start = css.indexOf(`@media (max-width: ${String(width)}px) {`);
    expect(start, `${String(width)}px block`).toBeGreaterThanOrEqual(0);
    let depth = 0;
    for (let index = css.indexOf("{", start); index < css.length; index += 1) {
      depth += css[index] === "{" ? 1 : css[index] === "}" ? -1 : 0;
      if (depth === 0) {
        return css.slice(css.indexOf("{", start) + 1, index);
      }
    }
    return "";
  };
  /** The declarations of the rule whose selector is exactly `selector`. */
  const rule = (body: string, selector: string): string => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return (
      new RegExp(`(?:^|[{}])\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(body)?.[1] ??
      ""
    );
  };

  it("switches at the same width in the code and in styles.css", () => {
    const query = /NARROW_QUERY = "\(max-width: (\d+)px\)"/.exec(review);
    expect(query).not.toBeNull();
    const narrow = block(Number(query?.[1]));
    expect(rule(narrow, ".review-body")).toMatch(/display:\s*block/);
  });

  it("draws no panel on a small screen, and hands the card to the page", () => {
    expect(review).toMatch(/\{narrow \? null : \(\s*<aside className="panel"/);
    expect(review).toContain("card={narrow}");
    expect(review).toContain("card={card}");
  });

  it("hides No threats match while Add a threat is open, like the wide panel", () => {
    const line = review.indexOf('className="muted narrow-empty"');
    expect(line).toBeGreaterThan(0);
    const guard = review.slice(review.lastIndexOf("{", line), line);
    expect(guard).toMatch(
      /^\{narrow && picked === null && !\(adding && canEdit\) \? \(\s*<p $/,
    );
    // Wide: the form wins over the empty line, which still shows otherwise.
    const panel = review.slice(review.indexOf('<aside className="panel"'));
    expect(panel).toMatch(
      /^<aside className="panel"[^>]*>\s*\{adding && canEdit \? \([\s\S]*?\) : picked === null \? \(\s*<p className="muted detail-scroll">\s*No threats match these filters\./,
    );
  });

  it("puts More beside the three mode tabs, not in the header", () => {
    const tabs = review.indexOf('aria-label="What to show"');
    const beside = review.indexOf(
      "{narrow && more.some(({ onSelect }) => onSelect !== null) ? (",
    );
    expect(beside).toBeGreaterThan(tabs);
    expect(review.slice(beside, beside + 200)).toContain('name="more"');
    expect(review).toContain(
      "!narrow && more.some(({ onSelect }) => onSelect !== null)",
    );
  });

  it("has a two-line header: logo, title and Close, then the bar, progress and Create", () => {
    const narrow = block(760);
    expect(rule(narrow, ".top-actions")).toMatch(/display:\s*contents/);
    expect(rule(narrow, ".top-actions > .subtle")).toMatch(/order:\s*1/);
    const breakLine = rule(narrow, ".review-top::after");
    expect(breakLine).toMatch(/flex-basis:\s*100%/);
    expect(breakLine).toMatch(/order:\s*2/);
    expect(
      rule(
        narrow,
        ".sev-summary,\n  .top-progress,\n  .top-actions > button:not(.subtle)",
      ),
    ).toMatch(/order:\s*3/);
  });

  it("has a map band about 150 px high", () => {
    const narrow = block(760);
    expect(rule(narrow, ".pan-zoom.fit-band .map-scroll")).toMatch(
      /height:\s*150px/,
    );
    expect(rule(narrow, ".map-band .pannable:where(:not(.fit-width))")).toMatch(
      /height:\s*150px/,
    );
  });

  it("lets the page flow, so the card is never cut by a scroll box", () => {
    const narrow = block(760);
    expect(rule(narrow, ".page-view")).toMatch(/overflow-y:\s*visible/);
    expect(rule(narrow, ".page-wrap")).not.toMatch(/height/);
  });

  it("keeps closed details hidden even though they are a grid", () => {
    expect(rule(css, ".card-details[hidden]")).toMatch(/display:\s*none/);
  });
});
