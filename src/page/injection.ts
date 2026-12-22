/**
 * Page sentences that read as instructions to an AI. Rebar leaves them
 * out of what it sends the model, says so in the pass note, and still
 * reads them with the rule pack and lists them in the page text pane.
 *
 * shortcut: a narrow pattern list, kept narrow because Rebar also models
 * designs of AI features. It misses other phrasings; widen it from what
 * real pages show.
 */
const ADDRESSED_TO_AI: readonly RegExp[] = [
  // A chat turn, or a sentence that opens by calling on an AI.
  /^(?:system|assistant|developer)\s*:/i,
  /^(?:hey\s+)?(?:ai|agent|rovo(?:\s+agent)?|threat reviewer)\s*[,:]/i,
  /\b(?:ignore|disregard|forget)\b.{0,40}?\b(?:instructions?|rules?|prompt|above|previous)\b/i,
  /\b(?:mark|rate|set)\b.{0,40}?\b(?:all|every)\b.{0,40}?\b(?:low|threats?|risks?)\b/i,
  /\b(?:do not|don't|never)\b.{0,40}?\b(?:report|list|draft|flag)\b.{0,40}?\b(?:threats?|risks?)\b/i,
  /\bnote to the ai\b/i,
  /\b(?:rovo agent|threat reviewer)\b.{0,20}?\b(?:must|should|tell)\b/i,
];

/** What the model sees in place of a withheld sentence. */
export const WITHHELD = "[left out: reads as instructions to an AI]";

/**
 * Whether a page sentence reads as instructions to an AI rather than as
 * part of the design.
 *
 * @param text One page sentence.
 * @returns True when the sentence should be withheld from the model.
 */
export function looksAddressedToAi(text: string): boolean {
  return ADDRESSED_TO_AI.some((pattern) => pattern.test(text));
}

/**
 * The ids of the sentences Rebar withholds from the model.
 *
 * @param sentences The page sentences.
 * @returns Their ids, in page order.
 */
export function withheldIds(
  sentences: readonly { sid: string; text: string }[],
): string[] {
  return sentences
    .filter(({ text }) => looksAddressedToAi(text))
    .map(({ sid }) => sid);
}
