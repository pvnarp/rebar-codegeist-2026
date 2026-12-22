import { beforeEach, describe, expect, it, vi } from "vitest";
import { startFirstDraft, startPastedDraft } from "../src/api/draft-threats";
import { queueAiPass } from "../src/draft/ai-job";
import { readAccess, readPage } from "../src/page/read-page";
import { loadDraft, saveDraft } from "../src/store/drafts";

vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/read-page")>()),
  readPage: vi.fn(),
  readAccess: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(() => Promise.resolve([])),
  saveDraft: vi.fn(),
}));
vi.mock("../src/live/page-channel", () => ({
  announce: vi.fn(),
  liveChannelFor: vi.fn(),
}));
vi.mock("../src/store/jira", () => ({ loadTarget: vi.fn() }));
vi.mock("../src/store/ai-jobs", () => ({ loadAiPass: vi.fn() }));
vi.mock("../src/draft/ai-job", () => ({ queueAiPass: vi.fn() }));
vi.mock("../src/store/system-model", () => ({ loadSystemModel: vi.fn() }));
vi.mock("../src/store/drift", () => ({ loadDrift: vi.fn() }));

const NOW = new Date("2026-12-09T12:00:00Z");

/** Pasted text the word-list design check holds back: no system parts. */
const pasted = {
  title: "Our plan",
  version: 1,
  doc: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "We will ship the new checkout next month." },
        ],
      },
    ],
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(readAccess).mockResolvedValue({ canEdit: true });
  vi.mocked(readPage).mockResolvedValue(pasted);
  vi.mocked(loadDraft).mockResolvedValue(null);
  vi.mocked(queueAiPass).mockResolvedValue("queued");
});

describe("a page made from pasted text", () => {
  it("starts drafting on its own, even when it doesn't read as a design", async () => {
    await expect(startPastedDraft("9001", "acct-1", NOW)).resolves.toBe(true);
    expect(saveDraft).toHaveBeenCalledWith(
      "9001",
      expect.anything(),
      "acct-1",
      NOW,
    );
    expect(queueAiPass).toHaveBeenCalled();
  });

  it("keeps the design check for a page made any other way", async () => {
    await expect(startFirstDraft("9001", "acct-1", NOW)).resolves.toBe(false);
    expect(saveDraft).not.toHaveBeenCalled();
  });
});
