import type { ReviewedThreat, Sentence } from "../../../src/api/types";

/**
 * The ids of the page sentences a threat came from. A threat keeps the
 * sentence ids of the draft that last found it, and a later draft of an
 * edited page can give those ids to other sentences. So a sentence counts
 * only while its text still matches the threat's quote.
 *
 * @param threat The threat, with its source ids and quotes.
 * @param sentences The page sentences of the latest draft.
 * @returns The ids of the sentences to highlight.
 */
export function sourceSentences(
  threat: Pick<ReviewedThreat, "source" | "quotes">,
  sentences: readonly Sentence[],
): Set<string> {
  const textOf = new Map(sentences.map(({ sid, text }) => [sid, text]));
  return new Set(
    threat.source.filter(
      (sid, index) =>
        textOf.has(sid) && textOf.get(sid) === threat.quotes[index],
    ),
  );
}
