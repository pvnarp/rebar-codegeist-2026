import type { ReviewedThreat, Story } from "../../../src/api/types";
import { partWords } from "./map";
import { WORST_FIRST } from "./summary";

type Counted = Pick<ReviewedThreat, "id" | "severity" | "review" | "story">;

/** What one part shows on the stories map. */
export interface PartChips<T extends Counted = ReviewedThreat> {
  /** Threats with a story, worst first: one key chip each. */
  stories: T[];
  /** Threats dismissed: one dashed chip for them all. */
  dismissed: number;
  /** Threats with no story that aren't dismissed. */
  open: number;
}

/**
 * Whether a threat names a part at all. One that doesn't is listed under
 * the stories map instead of on it.
 *
 * @param threat The threat.
 * @returns False when its part name has no words.
 */
export function hasPart(threat: Pick<ReviewedThreat, "part">): boolean {
  return partWords(threat.part).length > 0;
}

/**
 * Each part's chips: a key per story, worst first, then how many were
 * dismissed and how many are still open.
 *
 * @param nodeOf The part each threat sits on, by threat id.
 * @param threats The threats on the map.
 * @returns The chips by part id; parts with no threats have none.
 */
export function partChips<T extends Counted>(
  nodeOf: ReadonlyMap<string, string>,
  threats: readonly T[],
): Map<string, PartChips<T>> {
  const chips = new Map<string, PartChips<T>>();
  for (const threat of worstFirst(threats)) {
    const node = nodeOf.get(threat.id);
    if (node === undefined) {
      continue;
    }
    const held = chips.get(node) ?? { stories: [], dismissed: 0, open: 0 };
    if (threat.story !== null) {
      held.stories.push(threat);
    } else if (threat.review.status === "dismissed") {
      held.dismissed += 1;
    } else {
      held.open += 1;
    }
    chips.set(node, held);
  }
  return chips;
}

/**
 * The stories map's three numbers. A story counts whatever its review
 * says now; a dismissal counts only with its reason.
 *
 * @param threats Every threat on the page.
 * @returns Stories created, threats dismissed with a reason, and the rest
 *   still open.
 */
export function storyStats(threats: readonly Counted[]): {
  created: number;
  dismissed: number;
  open: number;
} {
  let created = 0;
  let dismissed = 0;
  let open = 0;
  for (const { story, review } of threats) {
    if (story !== null) {
      created += 1;
    } else if (review.status === "dismissed") {
      if (review.dismissReason !== null) {
        dismissed += 1;
      }
    } else {
      open += 1;
    }
  }
  return { created, dismissed, open };
}

/**
 * The threat the trail starts on: the worst one with a story.
 *
 * @param threats Every threat on the page.
 * @returns Its id, or null when no threat has a story.
 */
export function trailStart(threats: readonly Counted[]): string | null {
  return worstFirst(threats).find(({ story }) => story !== null)?.id ?? null;
}

/**
 * The flag after Create stories, such as "3 stories created in Jira
 * project RD". The project is read from the new keys, so it names where
 * they went.
 *
 * @param keys The new stories' keys.
 * @returns The title, or null when none were made.
 */
export function flagTitle(keys: readonly string[]): string | null {
  const first = keys[0];
  if (first === undefined) {
    return null;
  }
  const project = first.slice(0, Math.max(0, first.lastIndexOf("-")));
  const count = `${String(keys.length)} ${keys.length === 1 ? "story" : "stories"}`;
  return project === ""
    ? `${count} created in Jira`
    : `${count} created in Jira project ${project}`;
}

const CATEGORY_NAMES: Record<Story["status"], string> = {
  new: "To do",
  indeterminate: "In progress",
  done: "Done",
};

/**
 * A story's status as Jira names it, or its category when Rebar hasn't
 * heard the name yet.
 *
 * @param story The story.
 * @returns The status text.
 */
export function storyStatus(
  story: Pick<Story, "status" | "statusName">,
): string {
  return story.statusName ?? CATEGORY_NAMES[story.status];
}

/** Rough width of a chip character at the map's chip font. */
const CHIP_CHAR = 7.5;
/** A chip's side padding, both sides together. */
const CHIP_PAD = 16;
/** Room between two chips. */
export const CHIP_GAP = 4;

/**
 * A chip's width on the map, estimated from its label, since SVG can't
 * measure text before it is drawn.
 *
 * @param label The chip's text.
 * @returns The width in map units.
 */
export function chipWidth(label: string): number {
  return label.length * CHIP_CHAR + CHIP_PAD;
}

/**
 * The chip labels that fit along a box's top edge, and how many story
 * keys are left for a "+N" chip. Story keys come first, then
 * "Dismissed", then "N open"; when they don't all fit, keys are cut
 * first, so the counts always show.
 *
 * @param chips The part's chips.
 * @param room The width the row may take.
 * @returns The keys to draw and how many were cut. At least one key
 *   shows when there is one.
 */
export function fitChips<T extends Counted>(
  chips: PartChips<T>,
  room: number,
): { keys: T[]; more: number } {
  const fixed =
    (chips.dismissed > 0 ? chipWidth("Dismissed") + CHIP_GAP : 0) +
    (chips.open > 0 ? chipWidth(`${String(chips.open)} open`) + CHIP_GAP : 0);
  const keys: T[] = [];
  let used = fixed;
  for (const [index, threat] of chips.stories.entries()) {
    const width = chipWidth(threat.story?.key ?? "") + CHIP_GAP;
    const left = chips.stories.length - index - 1;
    const plus = left > 0 ? chipWidth(`+${String(left)}`) + CHIP_GAP : 0;
    if (used + width + plus > room && keys.length > 0) {
      break;
    }
    keys.push(threat);
    used += width;
  }
  return { keys, more: chips.stories.length - keys.length };
}

function worstFirst<T extends Counted>(threats: readonly T[]): T[] {
  return [...threats].sort(
    (a, b) => WORST_FIRST.indexOf(a.severity) - WORST_FIRST.indexOf(b.severity),
  );
}
