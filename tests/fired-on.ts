import { applyRules } from "../src/draft/rule-pack";
import { toSentences } from "../src/page/sentences";

/** Runs the pack on some sentences and returns the rule ids that fired. */
export function firedOn(...texts: string[]): string[] {
  return applyRules(toSentences(texts)).map(({ id }) => id);
}

/** A sentence that triggers each rule on its own. */
export const TRIGGERS: Record<string, string> = {
  "inbound-callback-spoofing": "The provider calls our callback endpoint.",
  "client-amount-tampering": "The app sends the refund amount.",
  "public-endpoint-rate-limit": "The public API serves the app.",
  "admin-action-audit": "Staff can edit orders from the admin screen.",
};
