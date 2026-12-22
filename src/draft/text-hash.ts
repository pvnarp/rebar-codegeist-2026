import { createHash } from "node:crypto";
import type { Draft } from "../api/types";

/**
 * Hashes a page's title and sentences, so the same text never pays for
 * the AI twice.
 *
 * @param draft The draft with the page's sentences.
 * @returns The SHA-256 of the text, in hex.
 */
export function textHash(
  draft: Pick<Draft, "pageTitle" | "sentences">,
): string {
  const hash = createHash("sha256").update(draft.pageTitle);
  for (const { sid, text } of draft.sentences) {
    hash.update(`\n${sid}\t${text}`);
  }
  return hash.digest("hex");
}
