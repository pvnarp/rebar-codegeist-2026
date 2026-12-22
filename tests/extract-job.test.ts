import { beforeEach, describe, expect, it, vi } from "vitest";
import { EXTRACT_VERSION } from "../prompts/extract-v1";
import { extractWithAi } from "../src/extract/ai-pass";
import { NO_PARTS, runExtraction } from "../src/extract/job";
import { saveSystemModel } from "../src/store/system-model";

vi.mock("../src/extract/ai-pass", () => ({ extractWithAi: vi.fn() }));
vi.mock("../src/store/system-model", () => ({ saveSystemModel: vi.fn() }));

const NOW = new Date("2026-12-04T12:00:00Z");
const key = {
  pageId: "524289",
  pageVersion: 4,
  textHash: "a".repeat(64),
  promptVersion: "draft-v1",
};
const sentences = [{ sid: "s1", text: "The API stores requests." }];
const model = {
  components: [
    {
      id: "c1",
      name: "API",
      kind: "process" as const,
      boundary: null,
      source: ["s1"],
    },
  ],
  flows: [],
  boundaries: [],
  assumptions: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});

describe("runExtraction", () => {
  it("saves a checked model as ready", async () => {
    vi.mocked(extractWithAi).mockResolvedValue({
      model,
      dropped: 1,
      tooMany: false,
    });
    await expect(
      runExtraction(key, "Refunds", sentences, () => NOW),
    ).resolves.toEqual(model);
    expect(extractWithAi).toHaveBeenCalledWith("Refunds", sentences);
    expect(saveSystemModel).toHaveBeenCalledWith(
      key,
      EXTRACT_VERSION,
      "ready",
      model,
      null,
      NOW,
    );
  });

  it("saves a page with too many parts with a note", async () => {
    vi.mocked(extractWithAi).mockResolvedValue({
      model: { ...model, components: [] },
      dropped: 0,
      tooMany: true,
    });
    await runExtraction(key, "Refunds", sentences, () => NOW);
    expect(saveSystemModel).toHaveBeenCalledWith(
      key,
      EXTRACT_VERSION,
      "too_many",
      expect.anything(),
      expect.stringContaining("more than 15 parts"),
      NOW,
    );
  });

  it("says the text doesn't read like a design when the AI finds no parts", async () => {
    vi.mocked(extractWithAi).mockResolvedValue({
      model: { ...model, components: [] },
      dropped: 0,
      tooMany: false,
    });
    await expect(
      runExtraction(key, "Notes", sentences, () => NOW),
    ).resolves.toBeNull();
    expect(saveSystemModel).toHaveBeenCalledWith(
      key,
      EXTRACT_VERSION,
      "failed",
      expect.anything(),
      NO_PARTS,
      NOW,
    );
    expect(NO_PARTS).toMatch(/doesn't read like a design/);
  });

  it("records a failed model call without throwing", async () => {
    vi.mocked(extractWithAi).mockRejectedValue(new Error("quota"));
    await expect(
      runExtraction(key, "Refunds", sentences, () => NOW),
    ).resolves.toBeNull();
    expect(saveSystemModel).toHaveBeenCalledWith(
      key,
      EXTRACT_VERSION,
      "failed",
      null,
      expect.stringContaining("couldn't draw"),
      NOW,
    );
  });

  it("says AI drafting is off when Forge refuses the model call", async () => {
    const refused = Object.assign(new Error("Forbidden"), {
      name: "ForgeLlmAPIError",
      status: 403,
    });
    vi.mocked(extractWithAi).mockRejectedValue(refused);
    await expect(
      runExtraction(key, "Refunds", sentences, () => NOW),
    ).resolves.toBeNull();
    expect(saveSystemModel).toHaveBeenCalledWith(
      key,
      EXTRACT_VERSION,
      "failed",
      null,
      "AI drafting is off on this site, so Rebar can't draw the system map.",
      NOW,
    );
  });

  it("says so when the answer failed the checks", async () => {
    vi.mocked(extractWithAi).mockRejectedValue(new TypeError("bad shape"));
    await runExtraction(key, "Refunds", sentences, () => NOW);
    expect(saveSystemModel).toHaveBeenCalledWith(
      key,
      EXTRACT_VERSION,
      "failed",
      null,
      expect.stringContaining("didn't pass Rebar's checks"),
      NOW,
    );
  });

  it("never throws, even when saving the failure fails", async () => {
    vi.mocked(extractWithAi).mockRejectedValue(new Error("quota"));
    vi.mocked(saveSystemModel).mockRejectedValue(new Error("db down"));
    await expect(
      runExtraction(key, "Refunds", sentences, () => NOW),
    ).resolves.toBeNull();
  });
});
