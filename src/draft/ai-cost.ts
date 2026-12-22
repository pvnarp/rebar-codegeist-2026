import { AsyncLocalStorage } from "node:async_hooks";
import type { Usage } from "@forge/llm";

/**
 * US dollars per million tokens, from Atlassian's Forge LLMs pricing page
 * (developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/),
 * updated Nov 17, 2026.
 */
export const PRICES: Readonly<
  Record<string, { input: number; output: number }>
> = {
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.5, output: 2.5 },
};

/** One model call's token counts, or null where the answer had none. */
export interface ModelCall {
  model: string;
  input: number | null;
  output: number | null;
}

const passCalls = new AsyncLocalStorage<ModelCall[]>();

/**
 * Notes one model call's tokens against the AI pass it runs in. Outside a
 * pass it does nothing.
 *
 * @param model The model id the call used.
 * @param usage The usage the answer returned, if any.
 */
export function recordUsage(model: string, usage: Usage | undefined): void {
  passCalls.getStore()?.push({
    model,
    input: usage?.input_tokens ?? null,
    output: usage?.output_tokens ?? null,
  });
}

/**
 * Runs one AI pass and logs one cost line for it afterwards, whether the
 * pass worked or threw.
 *
 * @param pageId The Confluence content id, the only page detail logged.
 * @param run The pass.
 * @returns What the pass returned.
 */
export async function withCostLog<T>(
  pageId: string,
  run: () => Promise<T>,
): Promise<T> {
  const calls: ModelCall[] = [];
  try {
    return await passCalls.run(calls, run);
  } finally {
    console.info(costLine(pageId, calls));
  }
}

/**
 * The cost line for one pass: the model id and tokens of every call, and
 * the total in dollars at PRICES. It holds ids and numbers only, never
 * page text. A call with no token count or no known price makes the total
 * a floor, marked "at least".
 *
 * @param pageId The Confluence content id.
 * @param calls The pass's model calls, in order.
 * @returns The line to log.
 */
export function costLine(pageId: string, calls: readonly ModelCall[]): string {
  let total = 0;
  const floor = calls.some(
    ({ model, input, output }) =>
      PRICES[model] === undefined || input === null || output === null,
  );
  const parts = calls.map(({ model, input, output }) => {
    const price = PRICES[model];
    if (price !== undefined) {
      total +=
        ((input ?? 0) * price.input + (output ?? 0) * price.output) / 1e6;
    }
    return `${model} in ${String(input ?? "?")} out ${String(output ?? "?")}`;
  });
  const list = parts.length === 0 ? "no model calls" : parts.join(", ");
  return `AI cost for page ${pageId}: ${list}; total ${floor ? "at least " : ""}$${total.toFixed(4)}`;
}
