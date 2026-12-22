import { describe, expect, it } from "vitest";
import type { AiPass } from "../src/api/types";
import type { SavedSystemModel } from "../src/extract/model";
import { draftSteps, elapsedText, runsLeftText } from "../static/map/src/steps";

const pass = (status: AiPass["status"]): AiPass => ({
  status,
  threatCount: 0,
  message: null,
});

const model: SavedSystemModel = {
  status: "ready",
  textHash: "a".repeat(64),
  message: null,
  model: { components: [], flows: [], boundaries: [], assumptions: [] },
};

const states = (
  ai: AiPass | null,
  saved: SavedSystemModel | null,
): string[] | undefined => draftSteps(ai, saved)?.map(({ state }) => state);

describe("draftSteps", () => {
  it("shows no steps when no AI pass is under way", () => {
    expect(draftSteps(null, null)).toBeNull();
    expect(draftSteps(pass("done"), model)).toBeNull();
    expect(draftSteps(pass("failed"), null)).toBeNull();
  });

  it("waits after reading the page while the pass is queued", () => {
    expect(states(pass("queued"), null)).toEqual([
      "done",
      "waiting",
      "waiting",
      "waiting",
    ]);
  });

  it("finds parts and drafts side by side once the pass runs", () => {
    expect(states(pass("running"), null)).toEqual([
      "done",
      "doing",
      "doing",
      "waiting",
    ]);
  });

  it("marks the parts found as soon as the model is saved", () => {
    expect(states(pass("running"), model)).toEqual([
      "done",
      "done",
      "doing",
      "waiting",
    ]);
  });
});

describe("elapsedText", () => {
  const start = "2026-12-09T10:00:00.000Z";
  const at = (seconds: number): number => Date.parse(start) + seconds * 1000;

  it("counts seconds, then minutes and seconds", () => {
    expect(elapsedText(start, at(40))).toBe("Running for 40 s");
    expect(elapsedText(start, at(125))).toBe("Running for 2 min 5 s");
  });

  it("never shows a negative time when the browser clock is behind", () => {
    expect(elapsedText(start, at(-3))).toBe("Running for 0 s");
  });

  it("shows nothing when the start time is unknown", () => {
    expect(elapsedText(null, at(10))).toBeNull();
    expect(elapsedText(undefined, at(10))).toBeNull();
    expect(elapsedText("not a time", at(10))).toBeNull();
  });
});

describe("runsLeftText", () => {
  it("says how many AI runs the site has left today", () => {
    expect(runsLeftText(12)).toBe("12 AI runs left today on this site.");
    expect(runsLeftText(1)).toBe("1 AI run left today on this site.");
    expect(runsLeftText(0)).toBe("No AI runs left today on this site.");
  });

  it("shows nothing when the count is unknown", () => {
    expect(runsLeftText(undefined)).toBeNull();
  });
});
