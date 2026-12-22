import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MacroState, ReviewedThreat } from "../src/api/types";
import { EP_THREATS } from "../scripts/screenshots/event-pipeline";
import { SCENARIOS } from "../scripts/screenshots/fixtures";
import type { ReadyView } from "../static/map/src/App";
import { SummaryCard } from "../static/map/src/SummaryCard";

// The bridge needs the Forge host; the card only uses it on click and to
// read the page sections, which the server render never runs.
vi.mock("@forge/bridge", () => ({
  router: {},
  makeInvoke: (): (() => Promise<never>) => () => new Promise(() => undefined),
}));

/** The drafted refunds page the screenshot harness shows on the card. */
const done = (
  SCENARIOS.find(({ name }) => name === "live-fix-card-light")?.responses
    .loadDraft as { state: MacroState }
).state;

const threats = (): ReviewedThreat[] => {
  if (done.draft === null) {
    throw new Error("The card fixture has no draft");
  }
  return done.draft.threats;
};

const withThreats = (list: ReviewedThreat[]): MacroState => ({
  ...done,
  draft: done.draft === null ? null : { ...done.draft, threats: list },
});

const noop = (): void => undefined;

const render = (state: MacroState): string => {
  const view: ReadyView = {
    kind: "ready",
    state,
    busy: false,
    message: null,
    notice: null,
    notDesign: false,
    refused: null,
  };
  return renderToStaticMarkup(
    <SummaryCard
      view={view}
      siteUrl={null}
      onDraft={noop}
      onReview={noop}
      onEdit={noop}
      onAdd={noop}
      onSetTarget={noop}
      onCreateStories={noop}
      onRecordReview={noop}
      onPickSection={noop}
      onCheckChanged={noop}
      onDraftAnyway={noop}
      onOpenReview={noop}
    />,
  );
};

const open = (list: ReviewedThreat[]): number =>
  list.filter(({ review }) => review.status === "draft").length;

describe("the scorecard", () => {
  it("has no map thumbnail", () => {
    const html = render(done);
    expect(html).not.toContain("Map of");
    expect(html).not.toContain("map-open");
  });

  it("shows the count to review, a block per threat and the legend", () => {
    const html = render(done);
    const toReview = open(threats());
    expect(html).toContain(
      `<span class="score-number">${String(toReview)}</span>`,
    );
    expect(html).toContain("threats to review");
    expect(html.match(/<rect class="block /g)).toHaveLength(threats().length);
    for (const severity of ["Critical", "High", "Medium", "Low"]) {
      expect(html).toMatch(new RegExp(`${severity} <strong>\\d+</strong>`));
    }
    expect(html).toMatch(/Reviewed so far: \d+ of \d+/);
  });

  it("gives the blocks a text alternative, so color is not the only cue", () => {
    const html = render(done);
    expect(html).toMatch(/<svg class="score-blocks"[^>]*role="img"/);
    expect(html).toMatch(/aria-label="\d+ threats: [^"]*critical/);
  });

  it("names the threat to fix first with its severity in words", () => {
    const html = render(done);
    expect(html).toContain("Fix this first");
    expect(html).toMatch(/class="sev-badge sev-\w+">(Critical|High)</);
    expect(html).toContain('class="worst-quote');
    expect(html).toMatch(/Sentence s\d+/);
  });

  it("keeps every editor action", () => {
    const html = render(done);
    expect(html).toMatch(/>Review \d+ threats</);
    expect(html).toMatch(/>Create (\d+ )?stor(y|ies)</);
    expect(html).toContain(">Redraft open threats<");
    expect(html).toContain(">Record review<");
    expect(html).toContain(">Change project<");
  });

  it("shows a reader without edit rights only the Review button", () => {
    const html = render({ ...done, canEdit: false });
    expect(html).toMatch(/>Review \d+ threats</);
    expect(html).not.toContain("Create");
    expect(html).not.toContain(">Redraft open threats<");
    expect(html).not.toContain(">Record review<");
    expect(html).not.toContain(">Change project<");
  });

  it("counts the stories in the Jira project once all are reviewed", () => {
    const list = threats().map((threat, index) => ({
      ...threat,
      review: { ...threat.review, status: "accepted" as const },
      story: {
        id: String(index),
        key: `RD-${String(index + 1)}`,
        status: "new" as const,
        statusName: null,
      },
    }));
    const html = render(withThreats(list));
    expect(html).toContain(
      `<span class="score-number">${String(list.length)}</span>`,
    );
    expect(html).toContain("stories in RD");
    expect(html).toContain("Every threat has a decision.");
    expect(html).not.toContain("Fix this first");
    expect(html).toContain(">Open review<");
  });

  it("shows the rule pack's threats and no AI facts without an AI pass", () => {
    const html = render({ ...done, ai: null });
    expect(html).toContain("No AI pass");
    expect(html).not.toContain("runs left today");
    expect(html).not.toContain("block-pending");
  });

  it("keeps a slot for AI threats and the steps while drafting", () => {
    const html = render({
      ...done,
      ai: {
        status: "running",
        threatCount: 0,
        message: null,
        startedAt: null,
        runsLeft: 4,
      },
    });
    expect(html).toContain('class="block-pending"');
    expect(html).toContain("Drafting progress");
    expect(html).toContain("AI drafting");
  });

  it("lists the footer facts from real data", () => {
    const html = render(done);
    expect(html).toContain("3 AI drafts failed Rebar&#x27;s checks");
    expect(html).toContain("19 AI runs left today");
    expect(html).toContain("Stories go to RD");
  });

  it("keeps what the page didn't say behind a chip", () => {
    expect(render(done)).toContain("6 assumptions the page didn&#x27;t state");
  });

  it("counts only threats to review in the legend, so it adds up to the headline", () => {
    // The Event pipeline sample: 12 threats (1 critical, 4 high, 5
    // medium, 2 low), the critical one accepted and one medium dismissed,
    // so 10 are left to review: 0, 4, 4 and 2.
    const decide = (
      threat: ReviewedThreat,
      status: "accepted" | "dismissed",
    ): ReviewedThreat => ({
      ...threat,
      review: { ...threat.review, status },
    });
    const list = EP_THREATS.map((threat) =>
      threat.id === "ep-sql"
        ? decide(threat, "accepted")
        : threat.id === "ep-backpressure"
          ? decide(threat, "dismissed")
          : threat,
    );
    expect(list).toHaveLength(12);
    expect(list.filter(({ severity }) => severity === "Critical")).toEqual([
      expect.objectContaining({ id: "ep-sql" }),
    ]);
    const html = render(withThreats(list));
    expect(html).toContain('<span class="score-number">10</span>');
    const legend = /<ul class="sev-legend"[^>]*>(.*?)<\/ul>/.exec(html)?.[1];
    if (legend === undefined) {
      throw new Error("The card has no legend");
    }
    const counts = [...legend.matchAll(/<strong>(\d+)<\/strong>/g)].map(
      ([, count]) => Number(count),
    );
    expect(counts).toEqual([0, 4, 4, 2]);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(10);
    // The total shows once in the card's text: the Reviewed so far line.
    expect(html).toContain("Reviewed so far: 2 of 12");
    const text = html.replace(/<[^>]*>/g, " ");
    expect(text.match(/\b12\b/g)).toHaveLength(1);
  });

  it("says why there is no map when the AI found no parts", () => {
    if (done.model === null) {
      throw new Error("The card fixture has no model");
    }
    const html = render({
      ...done,
      model: {
        ...done.model,
        status: "failed",
        message: "This text doesn't read like a design yet.",
      },
    });
    expect(html).toContain("This text doesn&#x27;t read like a design yet.");
  });
});
