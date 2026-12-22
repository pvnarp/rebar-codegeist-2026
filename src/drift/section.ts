import type { Sentence } from "../api/types";
import {
  passVersion,
  sentencesFor,
  type SectionRange,
} from "../draft/pass-version";
import type { AdfNode } from "../page/adf-text";
import { pageSections } from "../page/sections";
import { editedFrom } from "./align";

/**
 * Finds a reviewed section on the edited page. Its sentence ids shift
 * when text above it changes, so it is the section that holds the most of
 * its sentences, edited ones included. On a tie the first one wins.
 *
 * @param reviewed The section the reviewed model was drawn for.
 * @param before The sentences of the reviewed page.
 * @param doc The edited page.
 * @param after The edited page's sentences.
 * @returns The section's range on the edited page, or null when no
 *   section has any of its sentences.
 */
export function sectionOnPage(
  reviewed: SectionRange,
  before: readonly Sentence[],
  doc: AdfNode,
  after: readonly Sentence[],
): SectionRange | null {
  const texts = new Set(
    (sentencesFor(passVersion(reviewed), before) ?? []).map(({ text }) => text),
  );
  const origin = editedFrom(before, after);
  let best: SectionRange | null = null;
  let most = 0;
  for (const { from, to } of pageSections(doc)) {
    const held = (sentencesFor(passVersion({ from, to }), after) ?? []).filter(
      ({ text }) => texts.has(origin.get(text) ?? text),
    ).length;
    if (held > most) {
      best = { from, to };
      most = held;
    }
  }
  return best;
}
