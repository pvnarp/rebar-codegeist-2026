import type { Sentence } from "../api/types";

/** Endings that look like the end of a sentence but are not. */
const ABBREVIATION_END = /\b(e\.g|i\.e|vs|approx|incl|Mr|Ms|Mrs|Dr)\.\s*$/i;

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });

/**
 * Splits text blocks into sentences numbered in page order.
 *
 * @param blocks Text blocks from the page, in reading order.
 * @returns Sentences with ids `s1`, `s2`, and so on.
 */
export function toSentences(blocks: readonly string[]): Sentence[] {
  const texts = blocks.flatMap(splitBlock);
  return texts.map((text, index) => ({ sid: `s${index + 1}`, text }));
}

function splitBlock(block: string): string[] {
  const parts: string[] = [];
  for (const { segment } of segmenter.segment(block)) {
    const last = parts.at(-1);
    if (last !== undefined && ABBREVIATION_END.test(last)) {
      parts[parts.length - 1] = `${last}${segment}`;
    } else {
      parts.push(segment);
    }
  }
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

/**
 * Counts the words in a list of sentences.
 *
 * @param sentences The sentences to count.
 * @returns The number of whitespace-separated words.
 */
export function wordCount(sentences: readonly Sentence[]): number {
  return sentences.reduce(
    (total, { text }) => total + text.split(/\s+/).filter(Boolean).length,
    0,
  );
}
