import { describe, expect, it } from "vitest";
import type { ReviewedThreat } from "../src/api/types";
import {
  storyDescription,
  storySummary,
  type AdfBlock,
} from "../src/jira/story-body";

const threat = (overrides: Partial<ReviewedThreat> = {}): ReviewedThreat => ({
  id: "callback-spoofing",
  part: "Inbound callback",
  stride: "S",
  title: "Inbound callback can be spoofed",
  attackStory: ["Find the callback URL", "Post a fake success"],
  likelihood: { level: "medium", why: "The URL is guessable" },
  impact: { level: "high", why: "Refunds marked paid" },
  severity: "High",
  source: ["s7"],
  mitigation: "Verify the provider's signature",
  acceptanceCriteria: ["An unsigned callback is rejected with 401"],
  origin: "rule",
  quotes: ["The provider calls our /refunds/callback endpoint."],
  review: {
    status: "accepted",
    dismissReason: null,
    reviewedBy: "acct-1",
    reviewedAt: "2026-11-08T12:00:00.000Z",
  },
  current: true,
  story: null,
  ...overrides,
});

/** Every text in a document, in order. */
const texts = (node: AdfBlock): string[] => [
  ...(node.text === undefined ? [] : [node.text]),
  ...(node.content ?? []).flatMap(texts),
];

/** Every node type in a document. */
const types = (node: AdfBlock): string[] => [
  node.type,
  ...(node.content ?? []).flatMap(types),
];

describe("storySummary", () => {
  it("uses the threat's title", () => {
    expect(storySummary(threat())).toBe("Inbound callback can be spoofed");
  });

  it("collapses white space, which Jira summaries can't hold", () => {
    expect(storySummary(threat({ title: " A\n  title " }))).toBe("A title");
  });

  it("cuts a long title to the 255 characters Jira accepts", () => {
    const summary = storySummary(threat({ title: "x".repeat(300) }));
    expect(summary).toHaveLength(255);
    expect(summary.endsWith("…")).toBe(true);
  });
});

describe("storyDescription", () => {
  const page = { title: "Refunds design", url: "https://example.net/wiki/x" };

  it("is an ADF document", () => {
    const doc = storyDescription(threat(), page);
    expect(doc).toMatchObject({ version: 1, type: "doc" });
  });

  it("carries the quote, attack story, fix and acceptance criteria", () => {
    const all = texts(storyDescription(threat(), page));
    expect(all).toEqual(
      expect.arrayContaining([
        "The provider calls our /refunds/callback endpoint.",
        "Find the callback URL",
        "Post a fake success",
        "Verify the provider's signature",
        "An unsigned callback is rejected with 401",
      ]),
    );
    expect(all[0]).toBe(
      "High spoofing threat to Inbound callback, accepted in a Rebar threat model review.",
    );
  });

  it("links back to the design page", () => {
    const doc = storyDescription(threat(), page);
    const last = doc.content?.at(-1)?.content?.at(-1);
    expect(last).toEqual({
      type: "text",
      text: "Refunds design",
      marks: [{ type: "link", attrs: { href: page.url } }],
    });
  });

  it("leaves the link out when the page address is unknown", () => {
    const doc = storyDescription(threat(), null);
    expect(JSON.stringify(doc)).not.toContain("link");
  });

  it("keeps page text as plain text, never markup", () => {
    const quote = "<script>alert(1)</script> **bold** [x](https://evil)";
    const doc = storyDescription(threat({ quotes: [quote] }), null);
    expect(texts(doc)).toContain(quote);
    expect(JSON.stringify(doc)).not.toContain('"marks"');
  });

  it("leaves out empty sections, since ADF rejects empty text", () => {
    const doc = storyDescription(
      threat({
        quotes: [""],
        attackStory: [],
        mitigation: " ",
        acceptanceCriteria: [""],
      }),
      null,
    );
    expect(types(doc)).not.toContain("blockquote");
    expect(types(doc)).not.toContain("orderedList");
    expect(types(doc)).not.toContain("bulletList");
    expect(texts(doc).every((text) => text !== "")).toBe(true);
  });
});

describe("storyDescription accepted line", () => {
  const NOW = new Date("2026-12-09T18:00:00Z");
  const line = (doc: AdfBlock): AdfBlock | undefined => doc.content?.[1];

  it("mentions who accepted the threat, on the day they accepted it", () => {
    const doc = storyDescription(threat(), null, "acct-creator", NOW);
    expect(line(doc)).toEqual({
      type: "paragraph",
      content: [
        { type: "text", text: "Accepted by " },
        { type: "mention", attrs: { id: "acct-1" } },
        { type: "text", text: " on Nov 8, 2026." },
      ],
    });
  });

  it("falls back to the person creating the story, and today", () => {
    const review = {
      status: "accepted" as const,
      dismissReason: null,
      reviewedBy: null,
      reviewedAt: null,
    };
    const doc = storyDescription(
      threat({ review }),
      null,
      "557058:0c1d2e3f-aaaa-bbbb-cccc-111122223333",
      NOW,
    );
    expect(line(doc)?.content?.[1]).toEqual({
      type: "mention",
      attrs: { id: "557058:0c1d2e3f-aaaa-bbbb-cccc-111122223333" },
    });
    expect(texts(line(doc) ?? { type: "paragraph" })).toContain(
      " on Dec 9, 2026.",
    );
  });

  it("names nobody when no usable account id is known", () => {
    const review = {
      status: "accepted" as const,
      dismissReason: null,
      reviewedBy: '"><b>x</b>',
      reviewedAt: "2026-11-08T12:00:00.000Z",
    };
    const doc = storyDescription(threat({ review }), null, null, NOW);
    expect(line(doc)).toEqual({
      type: "paragraph",
      content: [{ type: "text", text: "Accepted on Nov 8, 2026." }],
    });
    expect(types(doc)).not.toContain("mention");
  });
});
