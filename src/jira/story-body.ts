import { formatDay } from "../api/dates";
import type { ReviewedThreat } from "../api/types";

/** Jira rejects a summary longer than this. */
const MAX_SUMMARY = 255;

/** A node of Atlassian Document Format, as Jira takes it. */
export interface AdfBlock {
  type: string;
  version?: number;
  attrs?: Record<string, unknown>;
  content?: AdfBlock[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

/** The design page a story links back to. */
export interface PageLink {
  title: string;
  url: string;
}

/**
 * The summary of the story for a threat.
 *
 * @param threat The accepted threat.
 * @returns The threat's title, cut to the length Jira accepts.
 */
export function storySummary(threat: ReviewedThreat): string {
  const title = threat.title.replace(/\s+/g, " ").trim();
  return title.length <= MAX_SUMMARY
    ? title
    : `${title.slice(0, MAX_SUMMARY - 1)}…`;
}

/**
 * The description of the story for a threat: the sentences that caused
 * it, the attack story, the fix and the acceptance criteria, with a link
 * back to the design page. Everything is plain text, so nothing from the
 * page can turn into markup in Jira.
 *
 * @param threat The accepted threat.
 * @param page The design page, when its address is known.
 * @param creator The person creating the story, named when the threat
 *   has no saved reviewer.
 * @param now The time the story is created, used when the threat has no
 *   saved accept time.
 * @param timeZone The zone of the person creating the story, from their
 *   browser, used only with `now`; a saved accept shows the day in the
 *   accepter's saved zone.
 * @returns The description as an ADF document.
 */
export function storyDescription(
  threat: ReviewedThreat,
  page: PageLink | null,
  creator: string | null = null,
  now: Date = new Date(),
  timeZone: string | null = null,
): AdfBlock {
  const content: AdfBlock[] = [
    paragraph(text(storyWhy(threat))),
    acceptedLine(threat, creator, now, timeZone),
  ];
  const quotes = threat.quotes.filter((quote) => quote.trim() !== "");
  if (quotes.length > 0) {
    content.push(heading("From the design page"));
    content.push({
      type: "blockquote",
      content: quotes.map((quote) => paragraph(text(quote))),
    });
  }
  const steps = threat.attackStory.filter((step) => step.trim() !== "");
  if (steps.length > 0) {
    content.push(heading("Attack story"));
    content.push(list("orderedList", steps));
  }
  if (threat.mitigation.trim() !== "") {
    content.push(heading("Fix"));
    content.push(paragraph(text(threat.mitigation)));
  }
  const criteria = threat.acceptanceCriteria.filter((c) => c.trim() !== "");
  if (criteria.length > 0) {
    content.push(heading("Acceptance criteria"));
    content.push(list("bulletList", criteria));
  }
  content.push(
    paragraph(
      text(
        `Likelihood ${threat.likelihood.level}: ${threat.likelihood.why}. Impact ${threat.impact.level}: ${threat.impact.why}.`,
      ),
    ),
  );
  if (page !== null && page.title.trim() !== "") {
    content.push(
      paragraph(text("Design page: "), {
        type: "text",
        text: page.title,
        marks: [{ type: "link", attrs: { href: page.url } }],
      }),
    );
  }
  return { version: 1, type: "doc", content };
}

/**
 * The story's first line, on why it exists, such as "High tampering
 * threat to Refunds API, accepted in a Rebar threat model review." The
 * stories map shows the same line.
 *
 * @param threat The accepted threat.
 * @returns The line.
 */
export function storyWhy(
  threat: Pick<ReviewedThreat, "severity" | "stride" | "part">,
): string {
  return `${threat.severity} ${strideName(threat.stride)} threat to ${threat.part}, accepted in a Rebar threat model review.`;
}

const STRIDE_NAMES: Record<ReviewedThreat["stride"], string> = {
  S: "spoofing",
  T: "tampering",
  R: "repudiation",
  I: "information disclosure",
  D: "denial of service",
  E: "elevation of privilege",
};

function strideName(stride: ReviewedThreat["stride"]): string {
  return STRIDE_NAMES[stride];
}

/** The shape of an Atlassian account id, such as `557058:0c1d…` or 24 hex digits. */
const ACCOUNT_ID = /^[A-Za-z0-9:_-]{1,128}$/;

/**
 * "Accepted by <person> on Dec 9, 2026". The person is a Jira mention of
 * their account id, so Jira shows their name: Rebar can't read a display
 * name without the read:jira-user scope, and no name text from anyone
 * goes into the story. Without a usable id it reads "Accepted on <date>".
 * The date is the day in the accepter's saved zone, as the Jira panel
 * shows it, or UTC for a review saved before Rebar kept the zone. With no
 * saved accept time it is today in the creator's zone.
 */
function acceptedLine(
  threat: ReviewedThreat,
  creator: string | null,
  now: Date,
  timeZone: string | null,
): AdfBlock {
  const by = [threat.review.reviewedBy, creator].find(
    (id): id is string => typeof id === "string" && ACCOUNT_ID.test(id),
  );
  const at = new Date(threat.review.reviewedAt ?? Number.NaN);
  const date = Number.isNaN(at.getTime())
    ? formatDay(now, timeZone)
    : formatDay(at, threat.review.reviewedZone);
  return by === undefined
    ? paragraph(text(`Accepted on ${date}.`))
    : paragraph(
        text("Accepted by "),
        { type: "mention", attrs: { id: by } },
        text(` on ${date}.`),
      );
}

function text(value: string): AdfBlock {
  return { type: "text", text: value };
}

function paragraph(...content: AdfBlock[]): AdfBlock {
  return { type: "paragraph", content };
}

function heading(value: string): AdfBlock {
  return { type: "heading", attrs: { level: 3 }, content: [text(value)] };
}

function list(type: "orderedList" | "bulletList", items: string[]): AdfBlock {
  return {
    type,
    content: items.map((item) => ({
      type: "listItem",
      content: [paragraph(text(item))],
    })),
  };
}
