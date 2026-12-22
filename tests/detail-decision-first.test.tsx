import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import type { GraphView } from "../src/graph/page-context";
import {
  ThreatDetail,
  ownersCount,
  partLine,
  toggleRow,
  type DetailRow,
} from "../static/map/src/ThreatDetail";

// The bridge needs the Forge host; the panel only uses it on click.
vi.mock("@forge/bridge", () => ({ router: {} }));

const threat = (change: Partial<ReviewedThreat> = {}): ReviewedThreat => ({
  id: "t1",
  part: "Refunds API",
  stride: "D",
  title: "Refund requests can flood the queue",
  attackStory: ["An attacker sends many", "The queue fills", "Refunds stall"],
  likelihood: { level: "medium", why: "Reachable from the internet" },
  impact: { level: "high", why: "Money leaves the company" },
  severity: "Medium",
  source: ["s21"],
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

const render = (
  options: {
    threat?: ReviewedThreat;
    owners?: GraphView;
    openRows?: ReadonlySet<DetailRow>;
    canEdit?: boolean;
    dismissing?: boolean;
  } = {},
): string =>
  renderToStaticMarkup(
    <ThreatDetail
      threat={options.threat ?? threat()}
      part="Refunds API"
      canEdit={options.canEdit ?? true}
      busy={false}
      siteUrl={null}
      quoteRemoved={false}
      position="11 of 17"
      onStep={() => undefined}
      boundary="Acme cloud"
      sources={[{ sid: "s21", section: "How a refund works", onPage: true }]}
      onShowInPage={() => undefined}
      others={[]}
      onPick={() => undefined}
      dismissing={options.dismissing ?? false}
      onDismissing={() => undefined}
      onReview={() => undefined}
      onEdit={() => undefined}
      onEditing={() => undefined}
      owners={options.owners ?? { kind: "empty" }}
      openRows={options.openRows ?? new Set()}
    />,
  );

/** Where each text first shows in the markup, failing when it's missing. */
const at = (html: string, text: string): number => {
  const index = html.indexOf(text);
  expect(index, text).toBeGreaterThanOrEqual(0);
  return index;
};

/** The markup of one collapsed row, from its button to its body's end. */
const row = (html: string, name: DetailRow): string => {
  const start = html.lastIndexOf(
    "<section",
    at(html, `aria-controls="detail-row-${name}"`),
  );
  return html.slice(start, html.indexOf("</section>", start));
};

describe("the detail panel's decision bar", () => {
  it("comes first: Accept, Dismiss, then 11 of 17, previous and next", () => {
    const html = render();
    const bar = html.slice(
      at(html, 'class="detail-bar"'),
      at(html, 'class="detail-scroll"'),
    );
    const order = [
      ">Accept</button>",
      ">Dismiss</button>",
      "11 of 17",
      'aria-label="Previous threat"',
      'aria-label="Next threat"',
    ].map((text) => at(bar, text));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(bar).toContain('class="primary"');
    // Nothing of the threat comes before the bar.
    expect(at(html, 'class="detail-bar"')).toBeLessThan(
      at(html, 'id="detail-title"'),
    );
  });

  it("has no footer at the bottom", () => {
    expect(render()).not.toContain("detail-footer");
    expect(render()).not.toContain("<footer");
  });

  it("asks for a reason in the bar when Dismiss is pressed", () => {
    const html = render({ dismissing: true });
    const bar = html.slice(
      at(html, 'class="detail-bar"'),
      at(html, 'class="detail-scroll"'),
    );
    expect(bar).toContain("Why dismiss it?");
    expect(bar).not.toContain(">Accept</button>");
    expect(bar).toContain("11 of 17");
  });

  it("shows the status and Reopen for a decided threat", () => {
    const decided = threat({
      review: {
        status: "accepted",
        dismissReason: null,
        reviewedBy: "acct-1",
        reviewedAt: null,
      },
    });
    const html = render({ threat: decided });
    const bar = html.slice(
      at(html, 'class="detail-bar"'),
      at(html, 'class="detail-scroll"'),
    );
    expect(bar).toContain(">Reopen</button>");
    expect(bar).toContain(">Accepted</span>");
    expect(bar).not.toContain(">Accept</button>");
  });

  it("shows only the status to a viewer who can't edit", () => {
    const html = render({ canEdit: false });
    expect(html).toContain(">To review</span>");
    expect(html).not.toContain(">Accept</button>");
    expect(html).not.toContain(">Reopen</button>");
  });

  it("stays in view: the bar is sticky at the panel's top", () => {
    const css = readFileSync("static/map/src/styles.css", "utf8");
    const rule = css.slice(css.indexOf(".detail-bar {"));
    const body = rule.slice(0, rule.indexOf("}"));
    expect(body).toContain("position: sticky;");
    expect(body).toContain("top: 0;");
  });
});

describe("the detail panel's order", () => {
  it("runs tags, title, the one line, quote, why it matters, fix, rows, edit", () => {
    const html = render();
    const order = [
      ">Medium</span>",
      ">Denial of service</span>",
      ">AI draft</span>",
      'id="detail-title"',
      "Refunds API inside Acme cloud · likelihood medium, impact high",
      "The Refunds API saves a pending refund.",
      "Show in page",
      "<h4>Why it matters</h4>",
      "<h4>Fix</h4>",
      'aria-controls="detail-row-steps"',
      'aria-controls="detail-row-done"',
      'aria-controls="detail-row-owners"',
      "Edit this threat",
    ].map((text) => at(html, text));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("shows the origin as quiet text, not a tag", () => {
    expect(render()).toContain('<span class="origin-text small">AI draft');
    expect(
      render({ threat: threat({ origin: "rule" }) }),
      "rule pack",
    ).toContain(">Rule pack</span>");
  });

  it("replaces the two meters with one line", () => {
    const html = render();
    expect(html).not.toContain("meter");
    expect(html).toContain(
      '<p class="part">Refunds API inside Acme cloud · likelihood medium, impact high</p>',
    );
  });
});

describe("the one line under the title", () => {
  it("names the part, its boundary, the likelihood and the impact", () => {
    expect(partLine(threat(), "Refunds API", "Acme cloud")).toBe(
      "Refunds API inside Acme cloud · likelihood medium, impact high",
    );
  });

  it("leaves the boundary out when the part is in none", () => {
    expect(
      partLine(
        threat({
          likelihood: { level: "low", why: "" },
          impact: { level: "low", why: "" },
        }),
        "Payment provider",
        null,
      ),
    ).toBe("Payment provider · likelihood low, impact low");
  });
});

describe("the three collapsed rows", () => {
  it("are buttons, closed at first, each with aria-expanded and a count", () => {
    const html = render({
      owners: {
        kind: "found",
        people: [
          { accountId: "a-1", name: "Sam Lee" },
          { accountId: "a-2", name: "Priya Shah" },
        ],
      },
    });
    for (const [name, label, count] of [
      ["steps", "How it goes wrong", "3 steps"],
      ["done", "Done when", "1 check"],
      ["owners", "Page owners", "2 people"],
    ] as const) {
      const markup = row(html, name);
      expect(markup).toContain('<button type="button"');
      expect(markup).toContain('aria-expanded="false"');
      expect(markup).toContain(`>${label}</span>`);
      expect(markup).toContain(`>${count}</span>`);
      expect(markup).toContain(`id="detail-row-${name}"`);
      expect(markup).toContain("hidden");
    }
  });

  it("show what is under them once open", () => {
    const html = render({
      openRows: new Set<DetailRow>(["steps", "done", "owners"]),
      owners: {
        kind: "found",
        people: [{ accountId: "a-1", name: "Sam Lee" }],
      },
    });
    for (const name of ["steps", "done", "owners"] as const) {
      const markup = row(html, name);
      expect(markup).toContain('aria-expanded="true"');
      expect(markup).not.toContain("hidden");
    }
    expect(row(html, "steps")).toContain("<li>The queue fills</li>");
    expect(row(html, "done")).toContain(
      "<li>Requests over the limit get 429</li>",
    );
    expect(row(html, "owners")).toContain("<li>Sam Lee</li>");
  });

  it("names page owners as plain text, never markup or links", () => {
    const html = render({
      openRows: new Set<DetailRow>(["owners"]),
      owners: {
        kind: "found",
        people: [{ accountId: "a-2", name: "Priya <b>Shah</b>" }],
      },
    });
    const owners = row(html, "owners");
    expect(owners).toContain("Priya &lt;b&gt;Shah&lt;/b&gt;");
    expect(owners).not.toContain("<a ");
  });

  it("says none found for an empty list and for an error alike", () => {
    for (const owners of [
      { kind: "empty" },
      { kind: "error", reason: "QUERY_NOT_FOUND" },
    ] as const) {
      expect(ownersCount(owners)).toBe("none found");
      const html = render({ owners, openRows: new Set<DetailRow>(["owners"]) });
      expect(row(html, "owners")).toContain(">none found</span>");
      expect(row(html, "owners")).toContain("No page owners or editors found");
    }
    expect(ownersCount({ kind: "loading" })).toBe("looking");
    expect(
      ownersCount({ kind: "found", people: [{ accountId: "a", name: "A" }] }),
    ).toBe("1 person");
  });
});

describe("open rows while the review stays open", () => {
  it("toggles one row without touching the others", () => {
    const open = toggleRow(new Set(), "steps");
    expect([...open]).toEqual(["steps"]);
    const both = toggleRow(open, "owners");
    expect([...both].sort()).toEqual(["owners", "steps"]);
    expect([...toggleRow(both, "steps")]).toEqual(["owners"]);
    // The set it was given is not changed.
    expect([...open]).toEqual(["steps"]);
  });

  it("keeps a row open when the panel moves to another threat", () => {
    const openRows = new Set<DetailRow>(["done"]);
    for (const shown of [
      threat(),
      threat({ id: "t2", acceptanceCriteria: ["One", "Two"] }),
    ]) {
      const html = render({ threat: shown, openRows });
      expect(row(html, "done")).toContain('aria-expanded="true"');
      expect(row(html, "steps")).toContain('aria-expanded="false"');
    }
  });

  it("is held by the review, not the panel drawn anew for each threat", () => {
    const review = readFileSync("static/map/src/Review.tsx", "utf8");
    expect(review).toContain("key={picked.id}");
    expect(review).toMatch(/useState<ReadonlySet<DetailRow>>/);
    expect(review).toContain("openRows={openRows}");
    expect(review).toContain("toggleRow(open, row)");
  });
});
