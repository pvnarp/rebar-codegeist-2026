import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadStoryOrigin } from "../src/api/story-origin";
import type { ReviewedThreat, SavedDraft } from "../src/api/types";
import { PageReadError, readLocation } from "../src/page/read-page";
import { textHash } from "../src/draft/text-hash";
import type { SavedSystemModel } from "../src/extract/model";
import { loadDraft, loadSentences } from "../src/store/drafts";
import { findStory } from "../src/store/story-source";
import { loadSystemModel } from "../src/store/system-model";

vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/read-page")>()),
  readLocation: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(),
}));
vi.mock("../src/store/system-model", () => ({ loadSystemModel: vi.fn() }));
vi.mock("../src/store/story-source", () => ({ findStory: vi.fn() }));

const context = { extension: { issue: { id: "10001" } } };

const threat = (id: string): ReviewedThreat => ({
  id,
  part: "Refunds API",
  stride: "T",
  title: `Threat ${id}`,
  attackStory: ["Step"],
  likelihood: { level: "medium", why: "Because" },
  impact: { level: "high", why: "Because" },
  severity: "High",
  source: ["s1"],
  mitigation: "Fix it",
  acceptanceCriteria: ["It is fixed"],
  origin: "rule",
  quotes: ["A sentence."],
  review: {
    status: "accepted",
    dismissReason: null,
    reviewedBy: "acct-1",
    reviewedAt: "2026-11-08T12:00:00.000Z",
  },
  current: true,
  story: { id: "10001", key: "SBX-7", status: "new", statusName: null },
});

const draft: SavedDraft = {
  pageTitle: "Saved title",
  pageVersion: 3,
  notes: [],
  threats: [threat("a"), threat("b")],
};

const sentences = [{ sid: "s1", text: "A sentence." }];

const model: SavedSystemModel = {
  status: "ready",
  textHash: textHash({ pageTitle: "Saved title", sentences }),
  message: null,
  model: {
    components: [
      {
        id: "c1",
        name: "Refunds API",
        kind: "process",
        boundary: null,
        source: ["s1"],
      },
    ],
    flows: [],
    boundaries: [],
    assumptions: [],
  },
};

const location = {
  title: "Refunds design",
  url: "https://example.atlassian.net/wiki/spaces/ENG/pages/524289",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(findStory).mockResolvedValue({ pageId: "524289", threatId: "b" });
  vi.mocked(readLocation).mockResolvedValue(location);
  vi.mocked(loadDraft).mockResolvedValue(draft);
  vi.mocked(loadSentences).mockResolvedValue(sentences);
  vi.mocked(loadSystemModel).mockResolvedValue(null);
});

describe("loadStoryOrigin", () => {
  it("shows the story's threat as it stands, without the story itself", async () => {
    const response = await loadStoryOrigin(context);
    expect(response).toEqual({
      ok: true,
      origin: {
        threat: { ...threat("b"), story: null },
        pageTitle: "Refunds design",
        pageUrl: location.url,
        model: null,
      },
    });
    expect(findStory).toHaveBeenCalledWith("10001");
    expect(readLocation).toHaveBeenCalledWith("page", "524289");
    expect(loadDraft).toHaveBeenCalledWith("524289");
  });

  it("takes the issue from the context only", async () => {
    for (const bad of [{}, { extension: { issue: { id: "10001; DROP" } } }]) {
      await expect(loadStoryOrigin(bad)).resolves.toEqual({
        ok: false,
        message: expect.stringContaining("which issue") as string,
      });
    }
    expect(findStory).not.toHaveBeenCalled();
  });

  it("says so for an issue Rebar didn't create", async () => {
    vi.mocked(findStory).mockResolvedValue(null);
    const response = await loadStoryOrigin(context);
    expect(response).toMatchObject({ ok: false });
    expect(readLocation).not.toHaveBeenCalled();
  });

  it("shows nothing to someone who can't read the page", async () => {
    vi.mocked(readLocation).mockRejectedValue(
      new PageReadError("You don't have permission to read this page.", 403),
    );
    const response = await loadStoryOrigin(context);
    expect(response).toEqual({
      ok: false,
      message: expect.stringContaining("can't read") as string,
    });
    expect(readLocation).toHaveBeenCalledTimes(1);
    expect(loadDraft).not.toHaveBeenCalled();
    expect(loadSystemModel).not.toHaveBeenCalled();
  });

  it("brings the page's system model, for the small map", async () => {
    vi.mocked(loadSystemModel).mockResolvedValue(model);
    await expect(loadStoryOrigin(context)).resolves.toMatchObject({
      ok: true,
      origin: { model },
    });
    expect(loadSystemModel).toHaveBeenCalledWith("524289");
  });

  it("leaves out a system model made from older page text", async () => {
    vi.mocked(loadSystemModel).mockResolvedValue({
      ...model,
      textHash: "older",
    });
    await expect(loadStoryOrigin(context)).resolves.toMatchObject({
      ok: true,
      origin: { model: null },
    });
  });

  it("finds a blog post when Confluence has no page by that id", async () => {
    vi.mocked(readLocation)
      .mockRejectedValueOnce(new PageReadError("Not found.", 404))
      .mockResolvedValueOnce(location);
    await expect(loadStoryOrigin(context)).resolves.toMatchObject({ ok: true });
    expect(readLocation).toHaveBeenLastCalledWith("blogpost", "524289");
  });

  it("hides the threat when there is neither page nor blog post", async () => {
    vi.mocked(readLocation).mockRejectedValue(
      new PageReadError("Not found.", 404),
    );
    await expect(loadStoryOrigin(context)).resolves.toEqual({
      ok: false,
      message: expect.stringContaining("can't read") as string,
    });
    expect(loadDraft).not.toHaveBeenCalled();
  });

  it("passes on Confluence's own message when it fails for another reason", async () => {
    vi.mocked(readLocation).mockRejectedValue(
      new PageReadError("Confluence didn't return the page.", 503),
    );
    await expect(loadStoryOrigin(context)).resolves.toEqual({
      ok: false,
      message: "Confluence didn't return the page.",
    });
    expect(readLocation).toHaveBeenCalledTimes(1);
  });

  it("passes platform errors on, so Forge can ask for consent", async () => {
    const consent = new Error("Authentication required");
    vi.mocked(readLocation).mockRejectedValue(consent);
    await expect(loadStoryOrigin(context)).rejects.toBe(consent);
    vi.mocked(readLocation)
      .mockRejectedValueOnce(new PageReadError("Not found.", 404))
      .mockRejectedValueOnce(consent);
    await expect(loadStoryOrigin(context)).rejects.toBe(consent);
    expect(console.error).toHaveBeenCalled();
  });

  it("falls back to the saved title when Confluence gives no address", async () => {
    vi.mocked(readLocation).mockResolvedValue(null);
    await expect(loadStoryOrigin(context)).resolves.toMatchObject({
      ok: true,
      origin: { pageTitle: "Saved title", pageUrl: null },
    });
  });

  it("says so when the threat is gone from the page's model", async () => {
    vi.mocked(findStory).mockResolvedValue({ pageId: "524289", threatId: "z" });
    await expect(loadStoryOrigin(context)).resolves.toMatchObject({
      ok: false,
    });
    vi.mocked(loadDraft).mockResolvedValue(null);
    await expect(loadStoryOrigin(context)).resolves.toMatchObject({
      ok: false,
    });
  });
});
