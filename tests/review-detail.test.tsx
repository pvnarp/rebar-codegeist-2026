import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReviewedThreat, Stride } from "../src/api/types";
import { ThreatDetail } from "../static/map/src/ThreatDetail";

// The bridge needs the Forge host; the detail only uses it on click.
vi.mock("@forge/bridge", () => ({ router: {} }));

const threat = (stride: Stride): ReviewedThreat => ({
  id: "t1",
  part: "Admin screen",
  stride,
  title: "Admin actions leave no audit record",
  attackStory: ["An insider acts", "Nothing records it"],
  likelihood: { level: "medium", why: "Insiders act" },
  impact: { level: "medium", why: "No proof" },
  severity: "Medium",
  source: ["s1"],
  mitigation: "Write an audit record",
  acceptanceCriteria: ["Every admin action is recorded"],
  origin: "rule",
  quotes: ["Staff can edit orders from the admin screen."],
  review: {
    status: "draft",
    dismissReason: null,
    reviewedBy: null,
    reviewedAt: null,
  },
  current: true,
  story: null,
});

const render = (stride: Stride): string =>
  renderToStaticMarkup(
    <ThreatDetail
      threat={threat(stride)}
      part="Admin screen"
      canEdit
      busy={false}
      siteUrl={null}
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

describe("the review's threat detail", () => {
  it("shows why it matters and the fix as headings, the rest as rows", () => {
    const html = render("R");
    for (const heading of ["Why it matters", "Fix"]) {
      expect(html).toContain(`<h4>${heading}</h4>`);
    }
    for (const row of ["How it goes wrong", "Done when"]) {
      expect(html).not.toContain(`<h4>${row}</h4>`);
      expect(html).toContain(`<span class="detail-row-label">${row}</span>`);
    }
  });

  it.each([
    ["S", "Spoofing"],
    ["T", "Tampering"],
    ["R", "Repudiation"],
    ["I", "Information disclosure"],
    ["D", "Denial of service"],
    ["E", "Elevation of privilege"],
  ] as const)("names STRIDE %s in full: %s", (stride, word) => {
    expect(render(stride)).toContain(`>${word}</span>`);
  });
});
