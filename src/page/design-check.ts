import type { Sentence } from "../api/types";
import { countImages, type AdfNode } from "./adf-text";
import { looksEnglish } from "./language";

/** Words that name a part of a system. */
const PARTS = new Set(
  (
    "api app backend browser bucket cache client cluster component container " +
    "database db endpoint frontend function gateway job lambda microservice " +
    "proxy queue server service storage store webhook worker"
  ).split(" "),
);

/** Words that name data a system holds or the people and systems using it. */
const DATA_AND_USERS = new Set(
  (
    "account admin caller certificate cookie credential customer data event " +
    "file key log message operator partner password payload pii record " +
    "request response role schema secret session table tenant token user"
  ).split(" "),
);

/** A design page names at least this many different parts, data or users. */
const MIN_TERMS = 2;

/** What the macro says before drafting a page that isn't a design yet. */
export const NOT_A_DESIGN =
  "This doesn't look like a design page yet. Rebar looks for the parts of a system, the data they hold and who uses them, and found too few here.";

/**
 * Guesses, from the page's own text and with no outside service, whether
 * it describes a system: it names at least one system part, and at least
 * {@link MIN_TERMS} different parts, data or users in all. A page that is
 * mostly a diagram, or not in English, passes, because the draft's own
 * notes explain those better.
 *
 * shortcut: a word-list guess; a design in unusual words may be flagged.
 * The person can draft anyway. Upgrade only if users report wrong notes.
 *
 * @param doc The page body.
 * @param sentences The page sentences.
 * @returns False when the page names too few parts, data or users.
 */
export function looksLikeDesign(
  doc: AdfNode,
  sentences: readonly Sentence[],
): boolean {
  if (countImages(doc) > 0 || !looksEnglish(sentences)) {
    return true;
  }
  const parts = new Set<string>();
  const others = new Set<string>();
  for (const { text } of sentences) {
    for (const word of text.toLowerCase().match(/\p{L}+/gu) ?? []) {
      const one = word.length > 3 ? word.replace(/s$/, "") : word;
      if (PARTS.has(one)) {
        parts.add(one);
      } else if (DATA_AND_USERS.has(one)) {
        others.add(one);
      }
    }
  }
  return parts.size > 0 && parts.size + others.size >= MIN_TERMS;
}
