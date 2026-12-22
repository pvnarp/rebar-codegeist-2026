import { chat } from "@forge/llm";
import {
  SYSTEM_PROMPT,
  TOOL_NAME,
  TOOL_PARAMETERS,
  pageMessage,
} from "../../prompts/draft-v1";
import {
  PART_SYSTEM_PROMPT,
  PART_TOOL_PARAMETERS,
  partsMessage,
} from "../../prompts/draft-v2";
import type { Sentence, Threat } from "../api/types";
import type { DraftPart } from "../extract/parts";
import { validateAiThreats, type Validated } from "../validate/ai-threats";
import { recordUsage } from "./ai-cost";

/** The model for drafting, per the architecture doc. */
export const DRAFT_MODEL = "claude-sonnet-5";

/** Room for sixteen threats with their stories and criteria. */
const MAX_OUTPUT_TOKENS = 8000;

/** The conversation sent to the model. */
export type Messages = Parameters<typeof chat>[0]["messages"];

/**
 * Asks the model for threats on a page, forcing its answer through the
 * output tool, and checks them. If the answer isn't the right shape, the
 * model gets one more try with the error; after that the error is thrown.
 *
 * @param title The page title.
 * @param sentences The page's numbered sentences.
 * @param ruleThreats The rule pack's threats, which the AI pass mustn't
 *   repeat.
 * @returns The threats that passed the checks, and how many were dropped.
 */
export function draftWithAi(
  title: string,
  sentences: readonly Sentence[],
  ruleThreats: readonly Threat[],
): Promise<Validated> {
  return draft(
    [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: pageMessage(title, sentences) },
    ],
    TOOL_PARAMETERS,
    (output) => validateAiThreats(output, sentences, ruleThreats),
  );
}

/**
 * Asks the model for threats part by part: each part of the system model
 * is listed with only the STRIDE letters its element type allows and the
 * sentences about it, and each threat comes back tied to its part. One
 * call covers every part, so a page costs one drafting call either way.
 *
 * @param title The page title.
 * @param sentences The sentences the model was drawn from.
 * @param parts The model's parts, with their letters and sentences.
 * @param ruleThreats The rule pack's threats, which the AI pass mustn't
 *   repeat.
 * @returns The threats that passed the checks, and how many were dropped.
 */
export function draftPartsWithAi(
  title: string,
  sentences: readonly Sentence[],
  parts: readonly DraftPart[],
  ruleThreats: readonly Threat[],
): Promise<Validated> {
  return draft(
    [
      { role: "system", content: PART_SYSTEM_PROMPT },
      { role: "user", content: partsMessage(title, sentences, parts) },
    ],
    PART_TOOL_PARAMETERS,
    (output) => validateAiThreats(output, sentences, ruleThreats, parts),
  );
}

/** One draft with one retry when the answer isn't the right shape. */
async function draft(
  messages: Messages,
  parameters: Record<string, unknown>,
  validate: (output: unknown) => Validated,
): Promise<Validated> {
  try {
    return validate(await ask(messages, parameters));
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
    messages.push({
      role: "user",
      content: `Your last answer couldn't be used: ${error.message} Call ${TOOL_NAME} once, with every required field.`,
    });
    return validate(await ask(messages, parameters));
  }
}

function ask(
  messages: Messages,
  parameters: Record<string, unknown>,
): Promise<unknown> {
  return askForTool({
    model: DRAFT_MODEL,
    messages,
    maxTokens: MAX_OUTPUT_TOKENS,
    name: TOOL_NAME,
    description: "Records the drafted threats.",
    parameters,
  });
}

/** One forced tool call: the model, the conversation and the tool. */
export interface ToolRequest {
  model: string;
  messages: Messages;
  maxTokens: number;
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/**
 * Sends the conversation, forcing the model to answer through one tool,
 * and returns the tool's arguments.
 *
 * @param request The model, conversation and tool.
 * @returns The tool call arguments, not yet checked.
 * @throws TypeError when the model didn't call the tool with an object.
 */
export async function askForTool(request: ToolRequest): Promise<unknown> {
  const { model, messages, maxTokens, name, description, parameters } = request;
  const response = await chat({
    model,
    messages,
    max_completion_tokens: maxTokens,
    tools: [{ type: "function", function: { name, description, parameters } }],
    tool_choice: { type: "function", function: { name } },
  });
  recordUsage(model, response.usage);
  const call = response.choices[0]?.message.tool_calls?.find(
    ({ function: fn }) => fn.name === name,
  );
  if (call === undefined) {
    throw new TypeError(`The answer didn't call ${name}.`);
  }
  const args: unknown = call.function.arguments;
  if (typeof args === "string") {
    try {
      return JSON.parse(args) as unknown;
    } catch {
      throw new TypeError("The tool arguments weren't valid JSON.");
    }
  }
  return args;
}
