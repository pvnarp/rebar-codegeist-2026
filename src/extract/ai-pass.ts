import {
  EXTRACT_PARAMETERS,
  EXTRACT_SYSTEM_PROMPT,
  EXTRACT_TOOL,
  extractMessage,
} from "../../prompts/extract-v1";
import type { Sentence } from "../api/types";
import { askForTool, type Messages } from "../draft/ai-pass";
import { validateSystemModel, type Extracted } from "../validate/system-model";

/**
 * The model for extraction, per the architecture doc. Checked against
 * developer.atlassian.com's Forge LLMs models list on 2026-12-04.
 */
export const EXTRACT_MODEL = "claude-haiku-5-5";

/** Room for fifteen parts, thirty flows and their citations. */
const MAX_OUTPUT_TOKENS = 4000;

/** What a second look tells the extraction about the reviewed model. */
export interface Redraw {
  /** The reviewed parts' names, to reuse for the same things. */
  partNames: readonly string[];
  /** Most parts the redraw may have. */
  maxParts: number;
}

/**
 * Asks the model for the system a page describes, forcing its answer
 * through the output tool, and checks it. If the answer isn't the right
 * shape, the model gets one more try with the error; after that the error
 * is thrown.
 *
 * @param title The page title.
 * @param sentences The page's numbered sentences.
 * @param redraw The reviewed model's names and the cap, for a second look;
 *   a first draft leaves it out.
 * @returns The model that passed the checks.
 */
export async function extractWithAi(
  title: string,
  sentences: readonly Sentence[],
  redraw?: Redraw,
): Promise<Extracted> {
  const messages: Messages = [
    { role: "system", content: EXTRACT_SYSTEM_PROMPT },
    {
      role: "user",
      content: extractMessage(title, sentences, undefined, redraw?.partNames),
    },
  ];
  try {
    return validateSystemModel(
      await ask(messages),
      sentences,
      redraw?.maxParts,
    );
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
    messages.push({
      role: "user",
      content: `Your last answer couldn't be used: ${error.message} Call ${EXTRACT_TOOL} once, with every required field.`,
    });
    return validateSystemModel(
      await ask(messages),
      sentences,
      redraw?.maxParts,
    );
  }
}

function ask(messages: Messages): Promise<unknown> {
  return askForTool({
    model: EXTRACT_MODEL,
    messages,
    maxTokens: MAX_OUTPUT_TOKENS,
    name: EXTRACT_TOOL,
    description: "Records the system model of the page.",
    parameters: EXTRACT_PARAMETERS,
  });
}
