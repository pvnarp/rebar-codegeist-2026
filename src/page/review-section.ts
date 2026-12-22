import { formatDay, zoneOrUtc } from "../api/dates";
import { isAccepted, type ReviewedThreat } from "../api/types";
import {
  SECTION_TITLE,
  isReviewSection,
  sectionMark,
  type AdfNode,
} from "./adf-text";

/** Plain words for each dismiss reason. */
const REASON_WORDS: Record<string, string> = {
  not_applicable: "not applicable",
  already_handled: "already handled",
  accepted_risk: "accepted risk",
  duplicate: "duplicate",
};

/** What goes into the section. */
export interface ReviewRecord {
  /** When the review was recorded. */
  at: Date;
  /** The recorder's zone, for the date; null or left out shows UTC. */
  timeZone?: string | null;
  /** Atlassian account id of the person who recorded it. */
  reviewer: string;
  /** The page's threats. Story keys are never written, so any are fine. */
  threats: readonly ReviewedThreat[];
  /** The site address, such as `https://x.atlassian.net`, for story links. */
  siteUrl: string | null;
}

/**
 * Builds the Security review section: the date, the reviewer, each
 * accepted risk with its story link, and each dismissed risk with its
 * reason. Risks the latest draft no longer finds are left out. Threat
 * text goes in as plain text nodes, never as links or markup, so text
 * from the page or the AI can't add a link.
 *
 * @param record What to write.
 * @returns A panel node.
 */
export function reviewSection(record: ReviewRecord): AdfNode {
  const threats = record.threats.filter(({ current }) => current);
  const accepted = threats.filter(({ review }) => isAccepted(review.status));
  const dismissed = threats.filter(
    ({ review }) => review.status === "dismissed",
  );
  const content: AdfNode[] = [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [text(SECTION_TITLE)],
    },
    paragraph([
      // The lozenge is how Rebar finds its own section again.
      sectionMark(),
      // Plain text, not an ADF date node: its docs don't say its unit.
      text(` Recorded on ${recordedDay(record)} by `),
      { type: "mention", attrs: { id: record.reviewer } },
      text(". Recording again from the Rebar macro replaces this section."),
    ]),
    paragraph([text(`Accepted risks (${String(accepted.length)})`, true)]),
    accepted.length === 0
      ? paragraph([text("None.")])
      : list(accepted.map((threat) => acceptedItem(threat, record.siteUrl))),
    paragraph([text(`Dismissed risks (${String(dismissed.length)})`, true)]),
    dismissed.length === 0
      ? paragraph([text("None.")])
      : list(dismissed.map(dismissedItem)),
  ];
  return { type: "panel", attrs: { panelType: "note" }, content };
}

/** The day in the recorder's zone, marked UTC when their zone is unknown. */
function recordedDay({ at, timeZone }: ReviewRecord): string {
  const zone = zoneOrUtc(timeZone);
  return zone === "UTC" ? `${formatDay(at, zone)} (UTC)` : formatDay(at, zone);
}

/**
 * The page with the section in place: Rebar's earlier section is replaced
 * where it stands, and any copies of it are removed; with none, the
 * section is added at the end. A section a person wrote, even under the
 * same heading, is kept as it is.
 *
 * @param doc The page body.
 * @param section The new section.
 * @returns A new document.
 */
export function withReviewSection(doc: AdfNode, section: AdfNode): AdfNode {
  const content = doc.content ?? [];
  const at = content.findIndex(isReviewSection);
  if (at === -1) {
    return { ...doc, content: [...content, section] };
  }
  return {
    ...doc,
    content: content.flatMap((node, index) =>
      index === at ? [section] : isReviewSection(node) ? [] : [node],
    ),
  };
}

/**
 * A link to a story by its issue id, so it still opens after the story
 * moves project. Matches the macro's own story links.
 *
 * @param siteUrl The site address.
 * @param issueId The Jira issue id.
 * @returns The address.
 */
export function storyUrl(siteUrl: string, issueId: string): string {
  return `${siteUrl}/issues/?jql=${encodeURIComponent(`id = ${issueId}`)}`;
}

/**
 * What the section calls every story. Never the key: every page reader
 * sees the section, and the macro hides keys per reader.
 */
export const STORY_LINK_TEXT = "Story in Jira";

function acceptedItem(threat: ReviewedThreat, siteUrl: string | null): AdfNode {
  const { story } = threat;
  let storyNodes: AdfNode[];
  if (story === null) {
    storyNodes = [text("no story yet")];
  } else if (siteUrl === null) {
    storyNodes = [text(STORY_LINK_TEXT)];
  } else {
    storyNodes = [
      {
        type: "text",
        text: STORY_LINK_TEXT,
        marks: [{ type: "link", attrs: { href: storyUrl(siteUrl, story.id) } }],
      } as AdfNode,
    ];
  }
  return listItem([
    text(`${threat.title} (${threat.severity}): `),
    ...storyNodes,
  ]);
}

function dismissedItem(threat: ReviewedThreat): AdfNode {
  const reason = threat.review.dismissReason;
  return listItem([
    text(
      `${threat.title}: ${reason === null ? "no reason given" : (REASON_WORDS[reason] ?? reason)}`,
    ),
  ]);
}

function text(value: string, strong = false): AdfNode {
  return strong
    ? ({ type: "text", text: value, marks: [{ type: "strong" }] } as AdfNode)
    : { type: "text", text: value };
}

function paragraph(content: AdfNode[]): AdfNode {
  return { type: "paragraph", content };
}

function list(items: AdfNode[]): AdfNode {
  return { type: "bulletList", content: items };
}

function listItem(content: AdfNode[]): AdfNode {
  return { type: "listItem", content: [paragraph(content)] };
}
