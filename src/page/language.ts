import type { Sentence } from "../api/types";

/** Below this many letters or words there is too little text to judge. */
const MIN_LETTERS = 60;
const MIN_WORDS = 20;

/** Common English words; English prose uses them in about every third word. */
const ENGLISH = new Set(
  (
    "a an and are as at be but by can do does for from has have if in into is " +
    "it its no not of on or our so than that the their then there these they " +
    "this to was we were what when where which who will with you"
  ).split(" "),
);

/**
 * Guesses whether a page is in English, from its own text and with no
 * outside service: mostly Latin letters, and at least one word in ten a
 * common English word. Technical English sits well above that; other
 * languages written in Latin letters sit well below it.
 *
 * shortcut: a word-list guess, not language detection; mixed-language
 * pages may go either way. Upgrade only if users report wrong notes.
 *
 * @param sentences The page sentences.
 * @returns False only when there is enough text and it doesn't look English.
 */
export function looksEnglish(sentences: readonly Sentence[]): boolean {
  const text = sentences.map(({ text: t }) => t).join(" ");
  const letters = text.match(/\p{L}/gu) ?? [];
  const latin = text.match(/[a-z]/gi) ?? [];
  if (letters.length < MIN_LETTERS) {
    return true;
  }
  if (latin.length / letters.length < 0.5) {
    return false;
  }
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length < MIN_WORDS) {
    return true;
  }
  const common = words.filter((word) => ENGLISH.has(word)).length;
  return common / words.length >= 0.1;
}
