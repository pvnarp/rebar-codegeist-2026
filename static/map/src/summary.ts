import {
  SEVERITIES,
  isAccepted,
  type AiPass,
  type ReviewedThreat,
  type Severity,
} from "../../../src/api/types";

/** Each STRIDE letter as the word the badge shows. */
export { STRIDE_WORDS } from "../../../src/api/types";

/** Severities from worst to least. */
export const WORST_FIRST: readonly Severity[] = [...SEVERITIES].reverse();

type Counted = Pick<ReviewedThreat, "severity" | "review">;

/**
 * How many threats there are of each severity, worst first.
 *
 * @param threats The threats.
 * @returns Each severity with its count, zero counts included.
 */
export function severityCounts(
  threats: readonly Counted[],
): { severity: Severity; count: number }[] {
  return WORST_FIRST.map((severity) => ({
    severity,
    count: threats.filter((threat) => threat.severity === severity).length,
  }));
}

/**
 * The card's one verdict line, such as "17 threats: 1 critical, 6 high,
 * 7 medium, 3 low. 1 accepted, 16 to review." Severities and statuses
 * with no threats are left out.
 *
 * @param threats Every threat on the page.
 * @returns The line.
 */
export function verdictText(threats: readonly Counted[]): string {
  const total = threats.length;
  if (total === 0) {
    return "No threats found.";
  }
  const mix = severityCounts(threats)
    .filter(({ count }) => count > 0)
    .map(({ severity, count }) => `${String(count)} ${severity.toLowerCase()}`)
    .join(", ");
  const accepted = threats.filter(({ review }) =>
    isAccepted(review.status),
  ).length;
  const dismissed = threats.filter(
    ({ review }) => review.status === "dismissed",
  ).length;
  const open = total - accepted - dismissed;
  const states = [
    accepted > 0 && `${String(accepted)} accepted`,
    dismissed > 0 && `${String(dismissed)} dismissed`,
    open > 0 && `${String(open)} to review`,
  ].filter((part): part is string => part !== false);
  return `${String(total)} ${total === 1 ? "threat" : "threats"}: ${mix}. ${states.join(", ")}.`;
}

/**
 * The most severe threats not dismissed, worst first, those still to
 * review before reviewed ones of the same severity.
 *
 * @param threats Every threat on the page, in list order.
 * @param severity Only this severity, or null for all.
 * @param count How many to return.
 * @returns Up to `count` threats.
 */
export function topThreats<T extends Counted>(
  threats: readonly T[],
  severity: Severity | null,
  count = 3,
): T[] {
  const rank = (threat: Counted): number =>
    WORST_FIRST.indexOf(threat.severity) * 2 +
    (threat.review.status === "draft" ? 0 : 1);
  return threats
    .filter(
      (threat) =>
        threat.review.status !== "dismissed" &&
        (severity === null || threat.severity === severity),
    )
    .map((threat, index) => ({ threat, index }))
    .sort((a, b) => rank(a.threat) - rank(b.threat) || a.index - b.index)
    .slice(0, count)
    .map(({ threat }) => threat);
}

/**
 * How many threats have a decision, out of all, such as "4 of 17
 * reviewed".
 *
 * @param threats Every threat on the page.
 * @returns The counts and the line.
 */
export function reviewProgress(threats: readonly Counted[]): {
  done: number;
  total: number;
  text: string;
} {
  const total = threats.length;
  const done = threats.filter(({ review }) => review.status !== "draft").length;
  return { done, total, text: `${String(done)} of ${String(total)} reviewed` };
}

/**
 * The card's small trust line, such as "AI added 14, Rebar's checks
 * removed 3, 19 AI runs left today." Only what is known goes in.
 *
 * @param ai The latest AI pass, or null.
 * @returns The line, or null when there is nothing to say.
 */
export function trustText(ai: AiPass | null): string | null {
  if (ai === null) {
    return null;
  }
  const runs = ai.runsLeft;
  const parts = [
    ai.status === "done" && `AI added ${String(ai.threatCount)}`,
    ai.status === "done" &&
      (ai.dropped ?? 0) > 0 &&
      `Rebar's checks removed ${String(ai.dropped)}`,
    runs !== undefined &&
      `${String(runs)} AI ${runs === 1 ? "run" : "runs"} left today`,
  ].filter((part): part is string => part !== false);
  if (parts.length === 0) {
    return null;
  }
  const line = parts.join(", ");
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
}

const DROPPED_NOTE =
  /Rebar's checks left out \d+ AI drafts?, [^.]*\. Only the ones that passed are shown\.\s*/;

/**
 * The AI pass's own note, for the card: why it failed or was skipped, or,
 * once done, what else it left out. The count of drafts the checks
 * removed is on the trust line, so it is not repeated here.
 *
 * @param ai The latest AI pass, or null.
 * @returns The note, or null.
 */
export function aiNote(ai: AiPass | null): string | null {
  const message = ai?.message;
  if (typeof message !== "string" || ai?.status === "queued") {
    return null;
  }
  if (ai?.status === "failed") {
    return message;
  }
  if (ai?.status !== "done") {
    return null;
  }
  const rest = message.replace(DROPPED_NOTE, "").trim();
  return rest === "" ? null : rest;
}
