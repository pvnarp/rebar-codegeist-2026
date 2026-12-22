import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { formatDay, zoneFrom, zoneOrUtc } from "../src/api/dates";
import { parseEditRequest } from "../src/api/edit-threat";
import { parseReviewRequest } from "../src/api/review-threat";
import type { ReviewedThreat, StoryOrigin } from "../src/api/types";
import { storyDescription, type AdfBlock } from "../src/jira/story-body";
import { reviewSection } from "../src/page/review-section";
import { Origin } from "../static/map/src/StoryOriginPanel";

// The bridge needs the Forge host; the panel only uses it on load and click.
vi.mock("@forge/bridge", () => ({
  router: {},
  view: {},
  makeInvoke: (): unknown => vi.fn(),
}));

/** 11:30 PM in Chicago on Dec 9, already Dec 10 in UTC. */
const LATE = "2026-12-10T05:30:00.000Z";
const CHICAGO = "America/Chicago";
const PAGE_URL = "https://one.atlassian.net/wiki/spaces/RD/pages/524289";

const threat = (
  reviewedAt: string,
  reviewedZone: string | null = null,
): ReviewedThreat => ({
  id: "callback-spoofing",
  part: "Inbound callback",
  stride: "S",
  title: "Inbound callback can be spoofed",
  attackStory: ["Post a fake success"],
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
    reviewedAt,
    reviewedZone,
  },
  current: true,
  story: null,
});

const origin = (
  reviewedAt: string,
  reviewedZone: string | null = null,
): StoryOrigin => ({
  threat: threat(reviewedAt, reviewedZone),
  pageTitle: "Refunds design",
  pageUrl: PAGE_URL,
  model: null,
});

const texts = (node: AdfBlock): string[] => [
  ...(node.text === undefined ? [] : [node.text]),
  ...(node.content ?? []).flatMap(texts),
];

/**
 * The date in the story description's "Accepted by … on <date>." line,
 * for an accept saved in `zone` and a story created in `creatorZone`.
 */
const descriptionDate = (
  reviewedAt: string,
  zone: string | null,
  creatorZone: string | null = null,
): string => {
  const doc = storyDescription(
    threat(reviewedAt, zone),
    null,
    null,
    new Date(),
    creatorZone,
  );
  const line = texts(doc.content?.[1] ?? { type: "paragraph" }).join("");
  return /on (.+)\.$/.exec(line)?.[1] ?? line;
};

/** The date in the Jira panel's "accepted on <date>." text. */
const panelDate = (reviewedAt: string, zone: string | null): string => {
  const html = renderToStaticMarkup(
    <Origin origin={origin(reviewedAt, zone)} />,
  );
  return /accepted on ([^.<]+)\./.exec(html)?.[1] ?? html;
};

describe("formatDay", () => {
  it("writes the date as Dec 9, 2026", () => {
    expect(formatDay(new Date("2026-12-09T18:00:00Z"), CHICAGO)).toBe(
      "Dec 9, 2026",
    );
  });

  it("gives the day in the reader's zone, not UTC's", () => {
    expect(formatDay(new Date(LATE), CHICAGO)).toBe("Dec 9, 2026");
    expect(formatDay(new Date(LATE), "UTC")).toBe("Dec 10, 2026");
    expect(formatDay(new Date("2026-12-09T20:00:00Z"), "Asia/Tokyo")).toBe(
      "Dec 10, 2026",
    );
  });

  it("falls back to UTC with no zone or one the runtime doesn't know", () => {
    expect(formatDay(new Date(LATE), null)).toBe("Dec 10, 2026");
    expect(formatDay(new Date(LATE), "Mars/Olympus")).toBe("Dec 10, 2026");
    expect(zoneOrUtc("Not a zone")).toBe("UTC");
    expect(zoneOrUtc("x".repeat(65))).toBe("UTC");
    expect(zoneOrUtc(CHICAGO)).toBe(CHICAGO);
  });
});

describe("the accepted date in Jira", () => {
  it.each([CHICAGO, "Asia/Tokyo", "UTC", null])(
    "is the same text in the story description and the panel near midnight (%s)",
    (zone) => {
      for (const at of [
        LATE,
        "2026-12-09T23:59:59.000Z",
        "2026-12-10T00:00:00.000Z",
      ]) {
        expect(panelDate(at, zone)).toBe(descriptionDate(at, zone));
      }
    },
  );

  it("says Dec 9 in both for a Chicago user accepting at 11:30 PM", () => {
    expect(descriptionDate(LATE, CHICAGO)).toBe("Dec 9, 2026");
    expect(panelDate(LATE, CHICAGO)).toBe("Dec 9, 2026");
  });

  it("is the accepter's day for every reader, whatever their own zone", () => {
    // Accepted at 11:30 PM in Chicago; stories created in Tokyo and LA.
    for (const creator of ["Asia/Tokyo", "America/Los_Angeles", null]) {
      expect(descriptionDate(LATE, CHICAGO, creator)).toBe("Dec 9, 2026");
    }
    expect(panelDate(LATE, CHICAGO)).toBe("Dec 9, 2026");
  });

  it("is the UTC day for a review saved before Rebar kept the zone", () => {
    const old = { ...threat(LATE), review: { ...threat(LATE).review } };
    delete old.review.reviewedZone;
    const doc = storyDescription(old, null, null, new Date(), CHICAGO);
    expect(texts(doc).join("")).toContain("on Dec 10, 2026.");
    expect(
      renderToStaticMarkup(
        <Origin origin={{ ...origin(LATE), threat: old }} />,
      ),
    ).toContain("accepted on Dec 10, 2026.");
  });
});

describe("the zone a review click sends", () => {
  const accept = {
    threatId: "callback-spoofing",
    decision: "accept",
    bodyHash: "a".repeat(64),
  };

  it("is kept on an accept when the runtime knows it", () => {
    expect(parseReviewRequest({ ...accept, timeZone: CHICAGO })).toEqual({
      ...accept,
      timeZone: CHICAGO,
    });
  });

  it("is dropped when invalid or missing, so the accept saves no zone", () => {
    for (const timeZone of ["Mars/Olympus", "x".repeat(65), 42, "", null]) {
      expect(parseReviewRequest({ ...accept, timeZone })).toEqual(accept);
    }
    expect(parseReviewRequest(accept)).toEqual(accept);
    expect(zoneFrom({ timeZone: "Mars/Olympus" })).toBeNull();
    expect(zoneFrom(undefined)).toBeNull();
  });

  it("is checked the same way on an edit", () => {
    const edit = {
      threatId: "callback-spoofing",
      title: "T",
      attackStory: ["S"],
      mitigation: "M",
      acceptanceCriteria: ["C"],
    };
    expect(parseEditRequest({ ...edit, timeZone: CHICAGO })?.timeZone).toBe(
      CHICAGO,
    );
    expect(
      parseEditRequest({ ...edit, timeZone: "Mars/Olympus" }),
    ).not.toHaveProperty("timeZone");
  });
});

describe("the Jira panel's map link", () => {
  it("opens the design page at its threat instead of drawing a map", () => {
    const html = renderToStaticMarkup(
      <Origin origin={origin(LATE, CHICAGO)} />,
    );
    expect(html).toContain(
      `<a href="${PAGE_URL}?rebarThreat=callback-spoofing">Open the map on the design page</a>`,
    );
    expect(html).not.toContain('class="map');
    expect(html).not.toContain("is outlined");
  });

  it("is left out when Confluence gives no page address", () => {
    const html = renderToStaticMarkup(
      <Origin origin={{ ...origin(LATE), pageUrl: null }} />,
    );
    expect(html).not.toContain("Open the map");
  });
});

describe("the Security review section's date", () => {
  const recorded = (timeZone: string | null): string =>
    texts(
      reviewSection({
        at: new Date(LATE),
        timeZone,
        reviewer: "acct-1",
        threats: [],
        siteUrl: null,
      }),
    ).join("");

  it("is the recorder's day in their zone", () => {
    expect(recorded(CHICAGO)).toContain("Recorded on Dec 9, 2026 by ");
  });

  it("says UTC when the recorder's zone is unknown", () => {
    expect(recorded(null)).toContain("Recorded on Dec 10, 2026 (UTC) by ");
  });
});
