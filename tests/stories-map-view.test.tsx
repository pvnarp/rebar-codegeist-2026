import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MacroState, ReviewedThreat } from "../src/api/types";
import { StoriesMap } from "../static/map/src/StoriesMap";

// The bridge needs the Forge host; links only use it on click.
vi.mock("@forge/bridge", () => ({ router: {}, makeInvoke: vi.fn() }));

const SITE = "https://one.atlassian.net";

const threat = (
  id: string,
  part: string,
  change: Partial<ReviewedThreat> = {},
): ReviewedThreat => ({
  id,
  part,
  stride: "S",
  title: `Threat ${id}`,
  attackStory: [],
  likelihood: { level: "low", why: "" },
  impact: { level: "high", why: "" },
  severity: "High",
  source: ["s1"],
  mitigation: "",
  acceptanceCriteria: [],
  origin: "ai",
  quotes: ["The callback is not signed."],
  review: {
    status: "accepted",
    dismissReason: null,
    reviewedBy: null,
    reviewedAt: null,
  },
  current: true,
  story: null,
  ...change,
});

const state = (threats: ReviewedThreat[]): MacroState => ({
  draft: {
    pageTitle: "Refunds",
    pageVersion: 2,
    threats,
    notes: [],
  },
  sentences: [{ sid: "s1", text: "The callback is not signed." }],
  ai: null,
  model: null,
  secondLook: null,
  jira: { projectKey: "RD", epicKey: null },
  canEdit: true,
});

const render = (threats: ReviewedThreat[]): string =>
  renderToStaticMarkup(
    <StoriesMap
      state={state(threats)}
      sections={[{ heading: "Callbacks", from: "s1", to: "s1" }]}
      siteUrl={SITE}
    />,
  );

describe("the stories map", () => {
  const threats = [
    threat("a", "Callback handler", {
      story: { id: "9", key: "RD-7", status: "new", statusName: "To Do" },
    }),
    threat("b", "Callback handler", {
      review: {
        status: "dismissed",
        dismissReason: "duplicate",
        reviewedBy: null,
        reviewedAt: null,
      },
    }),
    threat("c", "", { review: { ...threat("x", "").review, status: "draft" } }),
  ];
  const html = render(threats);

  it("draws key, dismissed and open chips on the map", () => {
    expect(html).toContain('aria-label="RD-7, High: Threat a"');
    expect(html).toContain(">Dismissed</text>");
  });

  it("lists a threat with no part under the map", () => {
    expect(html).toContain("No part named");
    expect(html).toMatch(/<strong>Open<\/strong> Threat c/);
  });

  it("shows the three numbers", () => {
    expect(html).toMatch(/<dt>Stories created<\/dt><dd>1<\/dd>/);
    expect(html).toMatch(/<dt>Dismissed with a reason<\/dt><dd>1<\/dd>/);
    expect(html).toMatch(/<dt>Still open<\/dt><dd>1<\/dd>/);
  });

  it("follows one trail from sentence to story", () => {
    expect(html).toContain("One trail, end to end");
    expect(html).toContain("The callback is not signed.");
    expect(html).toContain("s1 in Callbacks");
    expect(html).toContain(
      `href="${SITE}/browse/RD-7" target="_blank" rel="noopener noreferrer"`,
    );
    expect(html).toContain("To Do");
    expect(html).toContain(
      "High spoofing threat to Callback handler, accepted in a Rebar threat model review.",
    );
  });

  it("has no trail before any story", () => {
    expect(render([threat("a", "Callback handler")])).not.toContain(
      "One trail",
    );
  });
});
