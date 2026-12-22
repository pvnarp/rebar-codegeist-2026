import { EXTRACT_VERSION, MAX_PARTS } from "../../prompts/extract-v1";
import type { Sentence } from "../api/types";
import type { JobKey } from "../store/ai-jobs";
import { isAiOff } from "../draft/ai-off";
import { saveSystemModel } from "../store/system-model";
import { extractWithAi } from "./ai-pass";
import type { SystemModel } from "./model";

const TOO_MANY = `This page or section describes more than ${String(MAX_PARTS)} parts, so it likely covers several systems. Pick a section to model.`;
const FAILED =
  "Rebar couldn't draw the system map from this page. Redraft open threats to retry.";
const UNCHECKED =
  "The AI's system map didn't pass Rebar's checks. Redraft open threats to retry.";
const AI_OFF =
  "AI drafting is off on this site, so Rebar can't draw the system map.";
/** Shown in place of an empty map when the AI found no parts. */
export const NO_PARTS =
  "This text doesn't read like a design yet. Add its parts, who uses them, how data moves between them, where it's stored and how people sign in, then Redraft open threats.";

/**
 * Runs the extraction pass inside an AI pass and saves its outcome. It
 * runs before the drafting pass and never fails it: any error is logged
 * and saved as the model's status for the map to show, and the draft
 * then runs over the whole text without parts.
 *
 * shortcut: the AI pass's cache key carries the drafting prompt's version
 * only, so a new extraction prompt reaches a page on its next text
 * change. Fold EXTRACT_VERSION into the job key when the prompt changes
 * after launch.
 *
 * @param key The page text and prompt the AI pass is for.
 * @param title The page title.
 * @param sentences The page's numbered sentences.
 * @param now The clock.
 * @returns The model when it is ready to draft from, else null.
 */
export async function runExtraction(
  key: JobKey,
  title: string,
  sentences: readonly Sentence[],
  now: () => Date,
): Promise<SystemModel | null> {
  try {
    const result = await extractWithAi(title, sentences);
    console.info(
      `Extraction for page ${key.pageId}: ${String(result.model.components.length)} parts, ${String(result.model.flows.length)} flows, ${String(result.dropped)} dropped${result.tooMany ? ", too many parts" : ""}`,
    );
    const noParts = !result.tooMany && result.model.components.length === 0;
    await saveSystemModel(
      key,
      EXTRACT_VERSION,
      result.tooMany ? "too_many" : noParts ? "failed" : "ready",
      result.model,
      result.tooMany ? TOO_MANY : noParts ? NO_PARTS : null,
      now(),
    );
    return result.tooMany || noParts ? null : result.model;
  } catch (error) {
    console.error(`The extraction for page ${key.pageId} failed`, error);
    try {
      await saveSystemModel(
        key,
        EXTRACT_VERSION,
        "failed",
        null,
        isAiOff(error)
          ? AI_OFF
          : error instanceof TypeError
            ? UNCHECKED
            : FAILED,
        now(),
      );
    } catch (saveError) {
      console.error(
        `Saving the failed extraction for page ${key.pageId} failed`,
        saveError,
      );
    }
    return null;
  }
}
