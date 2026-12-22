/** What the macro says when Forge won't run a model call on the site. */
export const AI_OFF =
  "AI drafting is off on this site, so these threats come from Rebar's built-in rules.";

/**
 * Whether Forge refused the model call itself, as it does when Forge
 * LLMs aren't enabled or paid for on the site. A retry won't help.
 *
 * shortcut: Forge LLM docs (checked 2026-12-09) name no error for "not
 * enabled" or "billing off", and @forge/llm doesn't export its error
 * class, so this matches the ForgeLlmAPIError name and a 401, 402 or 403
 * status. Narrow it once a live billing-off run shows the real shape.
 *
 * @param error What the pass threw.
 * @returns True when the model call was refused.
 */
export function isAiOff(error: unknown): boolean {
  if (!(error instanceof Error) || error.name !== "ForgeLlmAPIError") {
    return false;
  }
  const { status } = error as { status?: unknown };
  return status === 401 || status === 402 || status === 403;
}
