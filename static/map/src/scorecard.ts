import {
  openWorstFirst,
  reviewCounts,
  type AiPass,
  type JiraTarget,
  type ReviewedThreat,
  type Severity,
  type SentenceSection,
} from "../../../src/api/types";
import { WORST_FIRST } from "./summary";

type Scored = Pick<ReviewedThreat, "id" | "severity" | "review">;

/** One threat's block on the scorecard, in SVG user units. */
export interface ScoreBlock {
  id: string;
  severity: Severity;
  /** Still waiting for a decision. */
  open: boolean;
  x: number;
  width: number;
}

/** The space between two blocks, in block units. */
export const BLOCK_GAP = 0.25;

/**
 * One block per threat, worst first, a critical block twice as wide as
 * the others. Threats of the same severity keep their list order.
 *
 * @param threats Every threat on the page, in list order.
 * @returns The blocks, and the total width they take.
 */
export function scoreBlocks(threats: readonly Scored[]): {
  blocks: ScoreBlock[];
  total: number;
} {
  const ordered = threats
    .map((threat, index) => ({ threat, index }))
    .sort(
      (a, b) =>
        WORST_FIRST.indexOf(a.threat.severity) -
          WORST_FIRST.indexOf(b.threat.severity) || a.index - b.index,
    );
  const blocks: ScoreBlock[] = [];
  let x = 0;
  for (const { threat } of ordered) {
    const width = threat.severity === "Critical" ? 2 : 1;
    blocks.push({
      id: threat.id,
      severity: threat.severity,
      open: threat.review.status === "draft",
      x,
      width,
    });
    x += width + BLOCK_GAP;
  }
  return { blocks, total: Math.max(0, x - BLOCK_GAP) };
}

/**
 * The threat to fix first: the worst one still waiting for a decision,
 * the first in list order among equals. Dismissed and decided threats
 * never count.
 *
 * @param threats Every threat on the page, in list order.
 * @returns The threat, or null when none is open.
 */
export function worstOpenThreat<T extends Scored>(
  threats: readonly T[],
): T | null {
  return openWorstFirst(threats)[0] ?? null;
}

/**
 * When the draft was made, for the header band, such as "Drafted 5 min
 * ago from version 3".
 *
 * @param draftedAt When the draft was saved, in ISO 8601, if known.
 * @param pageVersion The page version drafted.
 * @param now The time now, in milliseconds.
 * @returns The line.
 */
export function draftedText(
  draftedAt: string | undefined,
  pageVersion: number,
  now: number,
): string {
  const from = `from version ${String(pageVersion)}`;
  const at = Date.parse(draftedAt ?? "");
  if (Number.isNaN(at)) {
    return `Drafted ${from}`;
  }
  // A browser clock a little behind the server's never shows below zero.
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 1) {
    return `Drafted just now ${from}`;
  }
  if (minutes < 60) {
    return `Drafted ${String(minutes)} min ago ${from}`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `Drafted ${String(hours)} h ago ${from}`;
  }
  const day = new Date(at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  return `Drafted on ${day} ${from}`;
}

/** The scorecard's big number and the words beside it. */
export interface Headline {
  kind: "open" | "reviewed" | "empty";
  count: number;
  label: string;
}

/**
 * The scorecard's headline: the threats still to review; once every one
 * has a decision, the stories made in the target Jira project, or how
 * many were reviewed when there are no stories yet.
 *
 * @param threats Every threat on the page.
 * @param jira Where the page's stories go, if set.
 * @returns The headline.
 */
export function headline(
  threats: readonly Pick<ReviewedThreat, "review" | "story">[],
  jira: Pick<JiraTarget, "projectKey"> | null,
): Headline {
  if (threats.length === 0) {
    return { kind: "empty", count: 0, label: "threats found" };
  }
  const open = reviewCounts(threats).toReview;
  if (open > 0) {
    return {
      kind: "open",
      count: open,
      label: open === 1 ? "threat to review" : "threats to review",
    };
  }
  const stories = threats.filter(({ story }) => story !== null).length;
  if (stories > 0 && jira !== null) {
    return {
      kind: "reviewed",
      count: stories,
      label: `${stories === 1 ? "story" : "stories"} in ${jira.projectKey}`,
    };
  }
  return {
    kind: "reviewed",
    count: threats.length,
    label: threats.length === 1 ? "threat reviewed" : "threats reviewed",
  };
}

/**
 * The part with the most threats, when one has two or more. The first
 * part to reach the top count wins a tie.
 *
 * @param threats Every threat on the page, in list order.
 * @param partOf The part name a threat is on.
 * @returns The part and its count, or null.
 */
export function busiestPart<T>(
  threats: readonly T[],
  partOf: (threat: T) => string,
): { name: string; count: number } | null {
  const counts = new Map<string, number>();
  let best: { name: string; count: number } | null = null;
  for (const threat of threats) {
    const name = partOf(threat).trim();
    if (name === "") {
      continue;
    }
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);
    if (best === null || count > best.count) {
      best = { name, count };
    }
  }
  return best !== null && best.count >= 2 ? best : null;
}

function sentenceNumber(sid: string): number {
  return Number(sid.replace(/^s/, ""));
}

/**
 * Where a quoted sentence sits, such as "Sentence s12, under Data".
 *
 * @param sid The sentence id.
 * @param sections The page sections by sentence id; empty when unknown.
 * @returns The line.
 */
export function sentenceLine(
  sid: string,
  sections: readonly SentenceSection[],
): string {
  const at = sentenceNumber(sid);
  const section = sections.find(
    ({ from, to }) => sentenceNumber(from) <= at && at <= sentenceNumber(to),
  );
  if (section === undefined) {
    return `Sentence ${sid}`;
  }
  return section.heading === null
    ? `Sentence ${sid}, before the first heading`
    : `Sentence ${sid}, under ${section.heading}`;
}

/**
 * The footer's facts, in order: what the rule pack and the AI pass
 * found, what Rebar's checks left out, the AI runs left today and the
 * target Jira project. Only what is known goes in.
 *
 * @param threats Every threat on the page.
 * @param ai The latest AI pass, or null.
 * @param jira Where the page's stories go, if set.
 * @returns The facts.
 */
export function footerFacts(
  threats: readonly Pick<ReviewedThreat, "origin">[],
  ai: AiPass | null,
  jira: Pick<JiraTarget, "projectKey"> | null,
): string[] {
  const count = (origin: ReviewedThreat["origin"]): number =>
    threats.filter((threat) => threat.origin === origin).length;
  const people = count("person");
  const running = ai?.status === "queued" || ai?.status === "running";
  const facts = [
    `Rule pack ${String(count("rule"))}`,
    ai === null
      ? "No AI pass"
      : ai.status === "failed"
        ? "AI pass skipped"
        : running
          ? "AI drafting"
          : `AI ${String(count("ai"))}`,
  ];
  if (people > 0) {
    facts.push(`Added by people ${String(people)}`);
  }
  const dropped = ai?.status === "done" ? (ai.dropped ?? 0) : 0;
  if (dropped > 0) {
    facts.push(
      `${String(dropped)} AI ${dropped === 1 ? "draft" : "drafts"} failed Rebar's checks`,
    );
  }
  const runs = ai?.runsLeft;
  if (runs !== undefined) {
    facts.push(`${String(runs)} AI ${runs === 1 ? "run" : "runs"} left today`);
  }
  facts.push(
    jira === null ? "No Jira project yet" : `Stories go to ${jira.projectKey}`,
  );
  return facts;
}

/**
 * How many threats have a decision, such as "Reviewed so far: 4 of 17".
 *
 * @param threats Every threat on the page.
 * @returns The line.
 */
export function reviewedLine(
  threats: readonly Pick<ReviewedThreat, "review">[],
): string {
  const done = threats.length - reviewCounts(threats).toReview;
  return `Reviewed so far: ${String(done)} of ${String(threats.length)}`;
}
