import { PROMPT_VERSION } from "../../prompts/draft-v2";
import type { Sentence } from "../api/types";

/**
 * The prompt version of a pass that drafts only the parts a second look
 * found changed. It never matches a whole-page pass in the cache.
 */
export const CHANGED_VERSION = `${PROMPT_VERSION}#changed`;

/** The first and last sentence of a page section, such as `s12` and `s30`. */
export interface SectionRange {
  from: string;
  to: string;
}

/**
 * The prompt version a pass is keyed by. A pass over one section carries
 * the section's sentence ids, so it never matches a whole-page pass of
 * the same text in the cache, and the store needs no new column.
 *
 * @param section The section to model, or null for the whole page.
 * @returns The version, at most 32 characters for ids under s99999.
 */
export function passVersion(section: SectionRange | null): string {
  return withSection(PROMPT_VERSION, section);
}

/**
 * The version of a pass over the changed parts. It names the section the
 * model covers too, so the next second look still reads only that one.
 *
 * @param section The section the model was drawn for, or null.
 * @returns The version, at most 32 characters for ids up to s99999.
 */
export function changedVersion(section: SectionRange | null): string {
  return withSection(CHANGED_VERSION, section);
}

/**
 * Whether a pass drafts only the parts a second look found changed.
 *
 * @param promptVersion The pass's version.
 */
export function isChangedPass(promptVersion: string): boolean {
  return promptVersion.split("@")[0] === CHANGED_VERSION;
}

function withSection(version: string, section: SectionRange | null): string {
  return section === null
    ? version
    : `${version}@${section.from}-${section.to}`;
}

/**
 * The section a pass's version names.
 *
 * @param promptVersion The pass's version.
 * @returns The section, or null for a pass over the whole page.
 */
export function sectionOf(promptVersion: string): SectionRange | null {
  const [, from, to] = /@(s\d+)-(s\d+)$/.exec(promptVersion) ?? [];
  return from === undefined || to === undefined ? null : { from, to };
}

/**
 * The sentences a pass reads: the whole page, or the section its version
 * names.
 *
 * @param promptVersion The pass's version.
 * @param sentences The page's sentences, in page order.
 * @returns The sentences, or null when the section isn't on the page.
 */
export function sentencesFor(
  promptVersion: string,
  sentences: readonly Sentence[],
): readonly Sentence[] | null {
  const section = sectionOf(promptVersion);
  if (section === null) {
    return sentences;
  }
  const start = sentences.findIndex(({ sid }) => sid === section.from);
  const end = sentences.findIndex(({ sid }) => sid === section.to);
  return start === -1 || end < start ? null : sentences.slice(start, end + 1);
}
