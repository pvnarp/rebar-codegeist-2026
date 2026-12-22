import type { RedraftPreview, ReviewedThreat } from "../../../src/api/types";

/**
 * The card's button that drafts the page again. A redraft replaces only
 * threats nobody has reviewed; reviews, added threats and stories stay
 * (see saveDraft in src/store/drafts.ts).
 */
export const REDRAFT_LABEL = "Redraft open threats";

/**
 * The confirm's button when the page fails the design check: Draft then
 * only checks the page again and shows the note with Draft anyway (see
 * draftAndQueue in src/api/draft-threats.ts), so it redrafts nothing.
 */
const CHECK_LABEL = "Check the page";

/**
 * The confirm's go button, named for what it will do.
 *
 * @param preview The server's check, or null when it failed or is pending.
 * @returns "Check the page" when the page fails the design check, else
 *   "Redraft".
 */
export function confirmButtonLabel(preview: RedraftPreview | null): string {
  return preview?.ai === "not-design" ? CHECK_LABEL : "Redraft";
}

type Counted = Pick<ReviewedThreat, "review" | "origin" | "story">;

/**
 * What a redraft keeps and what it drafts again.
 *
 * @param threats The saved threats.
 * @returns Threats kept (reviewed, or added by a person), stories kept,
 *   and open threats it drafts again.
 */
export function redraftCounts(threats: readonly Counted[]): {
  kept: number;
  stories: number;
  open: number;
} {
  const open = threats.filter(
    ({ review, origin }) => review.status === "draft" && origin !== "person",
  ).length;
  return {
    kept: threats.length - open,
    stories: threats.filter(({ story }) => story !== null).length,
    open,
  };
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${String(n)} ${n === 1 ? one : many}`;
}

/** The AI part of the confirm line, from the server's check. */
function aiPart(preview: RedraftPreview | null): string {
  if (preview === null) {
    return "Couldn't check AI runs left today.";
  }
  const left = `${String(preview.runsLeft)} left today`;
  switch (preview.ai) {
    case "runs":
      return `Uses 1 of ${count(preview.runsLeft, "AI run")} left today.`;
    case "unchanged":
      return `Page text unchanged, so no AI run: ${left}.`;
    case "wait": {
      const minutes = Math.max(1, Math.ceil((preview.waitMs ?? 0) / 60_000));
      return `Rule pack only: next AI run in ${count(minutes, "min", "min")}, ${left}.`;
    }
    case "none-left":
      return "Rule pack only: 0 AI runs left today.";
    case "no-ai":
      return "Rule pack only: page empty or too long for AI.";
    case "not-design":
      // Draft then saves nothing and asks for no AI pass, and the card
      // offers Draft anyway (see draftAndQueue in src/api/draft-threats.ts).
      return `This page doesn't look like a design yet, so "${CHECK_LABEL}" uses no AI run and leaves every threat as it is. It then offers Draft anyway.`;
  }
}

/**
 * The one-line confirm before a redraft: what it keeps, what it drafts
 * again, and the AI runs left today.
 *
 * @param threats The saved threats.
 * @param hasMap Whether the card has a system map now.
 * @param preview The server's check, or null when it failed.
 * @returns The line.
 */
export function confirmText(
  threats: readonly Counted[],
  hasMap: boolean,
  preview: RedraftPreview | null,
): string {
  if (preview?.ai === "not-design") {
    return aiPart(preview);
  }
  const { kept, stories, open } = redraftCounts(threats);
  const keeps = `Keeps ${count(kept, "reviewed threat")}${
    stories > 0 ? ` and ${count(stories, "story", "stories")}` : ""
  }.`;
  // The map is drawn from the page text, so it is drawn again unless the
  // text is unchanged.
  const map = hasMap && preview?.ai !== "unchanged" ? " and the map" : "";
  return `${keeps} Redrafts ${count(open, "open threat")}${map}. ${aiPart(preview)}`;
}
