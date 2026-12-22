import type { AiPass } from "../../../src/api/types";
import type { SavedSystemModel } from "../../../src/extract/model";

/** Where one progress step stands. */
export type StepState = "done" | "doing" | "waiting";

export interface Step {
  label: string;
  state: StepState;
}

/**
 * The four progress steps of a draft, following the pipeline: read the
 * sentences, find the parts, draft threats, check them. The rule pack
 * has read the page by the time the AI pass is queued. Extraction and
 * drafting run side by side in the AI pass, and the check runs inside
 * it once drafting answers, so the check never shows as started.
 *
 * @param ai The latest AI pass.
 * @param model The system model of the drafted text, once saved.
 * @returns The steps, or null when no AI pass is under way.
 */
export function draftSteps(
  ai: AiPass | null,
  model: SavedSystemModel | null,
): Step[] | null {
  if (ai === null || (ai.status !== "queued" && ai.status !== "running")) {
    return null;
  }
  const running = ai.status === "running";
  const started: StepState = running ? "doing" : "waiting";
  return [
    { label: "Read the page", state: "done" },
    { label: "Find the parts", state: model === null ? started : "done" },
    { label: "Draft threats", state: started },
    { label: "Check the threats", state: "waiting" },
  ];
}

/**
 * How long the AI pass has been going, such as "Running for 40 s".
 *
 * @param startedAt When the pass was asked for, in ISO 8601.
 * @param now The time now, in milliseconds.
 * @returns The text, or null when the start time is unknown.
 */
export function elapsedText(
  startedAt: string | null | undefined,
  now: number,
): string | null {
  const start = Date.parse(startedAt ?? "");
  if (Number.isNaN(start)) {
    return null;
  }
  // A browser clock a little behind the server's never shows below zero.
  const seconds = Math.max(0, Math.floor((now - start) / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes === 0
    ? `Running for ${String(seconds)} s`
    : `Running for ${String(minutes)} min ${String(seconds % 60)} s`;
}

/**
 * How many AI runs the site has left today, in words.
 *
 * @param runsLeft The count, if known.
 * @returns The text, or null when the count is unknown.
 */
export function runsLeftText(runsLeft: number | undefined): string | null {
  if (runsLeft === undefined) {
    return null;
  }
  const runs =
    runsLeft === 0
      ? "No AI runs"
      : runsLeft === 1
        ? "1 AI run"
        : `${String(runsLeft)} AI runs`;
  return `${runs} left today on this site.`;
}

/**
 * What the macro says when a draft found no risks, naming what was
 * checked, so an empty list doesn't read as broken.
 *
 * @param sentences How many sentences of the page Rebar read.
 * @param pageVersion The page version drafted.
 * @param ai The latest AI pass.
 * @returns The line.
 */
export function noRisksText(
  sentences: number,
  pageVersion: number,
  ai: AiPass | null,
): string {
  const checks =
    ai?.status === "done" ? "the rule pack and the AI pass" : "the rule pack";
  const read = `${String(sentences)} ${sentences === 1 ? "sentence" : "sentences"}`;
  return `No threats in ${read} of version ${String(pageVersion)}, checked by ${checks}. Add detail and Redraft open threats.`;
}
