import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROMPT_VERSION } from "../prompts/draft-v2";
import { TOOL_NAME } from "../prompts/draft-v1";
import type { SavedDraft } from "../src/api/types";
import { costLine } from "../src/draft/ai-cost";
import { runAiPass } from "../src/draft/ai-job";
import { failAiPass, finishAiPass, startAiPass } from "../src/store/ai-jobs";
import { loadDraft, loadSentences } from "../src/store/drafts";

const chat = vi.hoisted(() => vi.fn());
vi.mock("@forge/llm", () => ({ chat }));
vi.mock("@forge/events", () => ({ Queue: vi.fn() }));
vi.mock("../src/store/ai-jobs", () => ({
  requestAiPass: vi.fn(),
  startAiPass: vi.fn(),
  finishAiPass: vi.fn(),
  failAiPass: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(),
}));
vi.mock("../src/store/system-model", () => ({ saveSystemModel: vi.fn() }));

const NOW = new Date("2026-11-11T12:00:00Z");
const PAGE_TEXT = "The refund worker sends the amount to the provider.";
const sentences = [{ sid: "s1", text: PAGE_TEXT }];
const key = {
  pageId: "524289",
  pageVersion: 4,
  textHash: "a".repeat(64),
  promptVersion: PROMPT_VERSION,
};
const draft: SavedDraft = {
  pageTitle: "Refunds",
  pageVersion: 4,
  notes: [],
  threats: [],
};

describe("costLine", () => {
  it("lists every call and prices the pass at the published rates", () => {
    expect(
      costLine("524289", [
        { model: "claude-haiku-5-5", input: 4000, output: 1000 },
        { model: "claude-sonnet-5", input: 6000, output: 3000 },
      ]),
    ).toBe(
      "AI cost for page 524289: claude-haiku-5-5 in 4000 out 1000, claude-sonnet-5 in 6000 out 3000; total $0.0465",
    );
  });

  it("marks the total as a floor when a count or a price is missing", () => {
    expect(
      costLine("1", [
        { model: "claude-sonnet-5", input: null, output: 100 },
        { model: "some-new-model", input: 10, output: 10 },
      ]),
    ).toBe(
      "AI cost for page 1: claude-sonnet-5 in ? out 100, some-new-model in 10 out 10; total at least $0.0010",
    );
  });

  it("says so when the pass made no model calls", () => {
    expect(costLine("1", [])).toBe(
      "AI cost for page 1: no model calls; total $0.0000",
    );
  });
});

describe("runAiPass against the model", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.mocked(startAiPass).mockResolvedValue(true);
    vi.mocked(loadDraft).mockResolvedValue(draft);
    vi.mocked(loadSentences).mockResolvedValue(sentences);
  });

  const logged = (): string[] =>
    [
      ...vi.mocked(console.info).mock.calls,
      ...vi.mocked(console.error).mock.calls,
    ].map((args) => args.map(String).join(" "));

  it("shows the rule pack's risks with a note when the model call is refused", async () => {
    chat.mockRejectedValue(new Error("Model not allowed"));
    await expect(runAiPass({ body: key }, () => NOW)).resolves.toBeUndefined();
    expect(failAiPass).toHaveBeenCalledWith(
      key,
      expect.stringContaining("only the rule pack's threats are shown"),
      NOW,
    );
    expect(finishAiPass).not.toHaveBeenCalled();
    expect(console.info).toHaveBeenCalledWith(
      "AI cost for page 524289: no model calls; total $0.0000",
    );
  });

  it("logs one cost line with every call's tokens, and no page text", async () => {
    chat.mockResolvedValue({
      choices: [
        {
          finish_reason: "tool_use",
          message: {
            role: "assistant",
            content: "",
            tool_calls: [
              {
                id: "call-1",
                type: "function",
                index: 0,
                function: { name: TOOL_NAME, arguments: { threats: [] } },
              },
            ],
          },
        },
      ],
      usage: { input_tokens: 1000, output_tokens: 200, total_tokens: 1200 },
    });
    await runAiPass({ body: key }, () => NOW);
    // Two extraction calls answer with the wrong tool, so the map fails
    // and one drafting call runs over the whole text.
    const costs = logged().filter((line) => line.startsWith("AI cost"));
    expect(costs).toEqual([
      "AI cost for page 524289: claude-haiku-5-5 in 1000 out 200, claude-haiku-5-5 in 1000 out 200, claude-sonnet-5 in 1000 out 200; total $0.0060",
    ]);
    expect(finishAiPass).toHaveBeenCalled();
    expect(logged().join("\n")).not.toContain(PAGE_TEXT);
  });
});
