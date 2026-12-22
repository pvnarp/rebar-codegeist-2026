import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import { createdLine } from "../src/jira/created-notice";
import { NoticeText } from "../static/map/src/JiraLink";
import { ThreatDetail } from "../static/map/src/ThreatDetail";

// The bridge needs the Forge host; links only use it on click.
vi.mock("@forge/bridge", () => ({ router: {} }));

const SITE = "https://one.atlassian.net";
const NEW_TAB = 'target="_blank" rel="noopener noreferrer"';

const keys = (n: number): { id: string; key: string }[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `100${String(i + 1)}`,
    key: `RD-${String(i + 1)}`,
  }));

const notice = (
  created: { key: string }[],
  rest = "",
  siteUrl: string | null = SITE,
): string =>
  renderToStaticMarkup(
    <NoticeText
      notice={createdLine(created.map(({ key }) => key)) + rest}
      created={created}
      siteUrl={siteUrl}
    />,
  );

describe("the Create stories notice", () => {
  it("names the story's key", () => {
    expect(createdLine(["RD-1"])).toBe("Created 1 story: RD-1.");
    expect(createdLine(["RD-1", "RD-2"])).toBe(
      "Created 2 stories: RD-1, RD-2.",
    );
  });

  it("links the key to its Jira issue in a new tab", () => {
    expect(notice(keys(1))).toBe(
      `Created 1 story: <a href="${SITE}/browse/RD-1" ${NEW_TAB}>RD-1</a>.`,
    );
  });

  it("names three keys past three, then links a search for them all", () => {
    expect(createdLine(keys(5).map(({ key }) => key))).toBe(
      "Created 5 stories: RD-1, RD-2, RD-3 and 2 others.",
    );
    const html = notice(keys(5));
    expect(html).toContain(`<a href="${SITE}/browse/RD-3" ${NEW_TAB}>RD-3</a>`);
    expect(html).not.toContain("RD-4<");
    const jql = encodeURIComponent("key in (RD-1, RD-2, RD-3, RD-4, RD-5)");
    expect(html).toContain(
      `<a href="${SITE}/issues/?jql=${jql}" ${NEW_TAB}>View all 5 in Jira</a>`,
    );
  });

  it("keeps the rest of the notice after the keys", () => {
    expect(notice(keys(1), " 1 more to create; click again.")).toMatch(
      /RD-1<\/a>\. 1 more to create; click again\.$/,
    );
  });

  it("stays plain text when the site address is unknown", () => {
    expect(notice(keys(1), "", null)).toBe("Created 1 story: RD-1.");
  });
});

describe("the review's threat with a story", () => {
  const threat: ReviewedThreat = {
    id: "t1",
    part: "Refunds API",
    stride: "T",
    title: "Refund amounts can be changed",
    attackStory: ["Step"],
    likelihood: { level: "medium", why: "Because" },
    impact: { level: "high", why: "Because" },
    severity: "High",
    source: ["s1"],
    mitigation: "Sign the amount",
    acceptanceCriteria: ["It is signed"],
    origin: "rule",
    quotes: ["A sentence."],
    review: {
      status: "accepted",
      dismissReason: null,
      reviewedBy: "acct-1",
      reviewedAt: null,
    },
    current: true,
    story: { id: "1001", key: "RD-1", status: "new", statusName: null },
  };

  const render = (siteUrl: string | null): string =>
    renderToStaticMarkup(
      <ThreatDetail
        threat={threat}
        part="Refunds API"
        canEdit
        busy={false}
        siteUrl={siteUrl}
        quoteRemoved={false}
        position="1 of 1 in page order"
        onStep={() => undefined}
        boundary={null}
        sources={[]}
        onShowInPage={() => undefined}
        others={[]}
        onPick={() => undefined}
        dismissing={false}
        onDismissing={() => undefined}
        onReview={() => undefined}
        onEdit={() => undefined}
        onEditing={() => undefined}
      />,
    );

  it("links its key to the issue in a new tab", () => {
    const jql = encodeURIComponent("id = 1001");
    expect(render(SITE)).toContain(
      `<a href="${SITE}/issues/?jql=${jql}" ${NEW_TAB}>RD-1</a>`,
    );
  });

  it("shows the key as text when the site address is unknown", () => {
    expect(render(null)).toContain("<span>RD-1</span>");
  });
});
