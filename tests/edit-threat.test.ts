import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addThreat,
  editThreat,
  parseAddRequest,
  parseEditRequest,
} from "../src/api/edit-threat";
import { EDIT_ONLY } from "../src/api/macro-context";
import type { SavedDraft } from "../src/api/types";
import { announce } from "../src/live/page-channel";
import { readAccess } from "../src/page/read-page";
import { loadDraft as loadSaved, loadSentences } from "../src/store/drafts";
import { loadAiPass } from "../src/store/ai-jobs";
import { loadTarget } from "../src/store/jira";
import { saveAddedThreat, saveEdit } from "../src/store/reviews";
import { loadSystemModel } from "../src/store/system-model";

vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/read-page")>()),
  readAccess: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(),
}));
vi.mock("../src/store/reviews", () => ({
  saveEdit: vi.fn(),
  saveAddedThreat: vi.fn(),
}));
vi.mock("../src/live/page-channel", () => ({ announce: vi.fn() }));
vi.mock("../src/store/jira", () => ({ loadTarget: vi.fn() }));
vi.mock("../src/store/ai-jobs", () => ({ loadAiPass: vi.fn() }));
vi.mock("../src/store/system-model", () => ({ loadSystemModel: vi.fn() }));

const context = {
  accountId: "acct-1",
  extension: { content: { id: "524289", type: "page" } },
};
const NOW = new Date("2026-11-08T12:00:00Z");
const saved: SavedDraft = {
  pageTitle: "Design",
  pageVersion: 4,
  threats: [],
  notes: [],
};
const text = {
  title: "Replay of a signed webhook",
  attackStory: ["Capture a webhook", "", "Send it again"],
  mitigation: "Reject webhooks older than five minutes",
  acceptanceCriteria: ["A replayed webhook gets 401"],
};
const edit = { threatId: "webhook-replay", ...text };
const add = {
  part: "Partner webhook",
  stride: "S",
  likelihood: "high",
  impact: "medium",
  source: ["s1"],
  ...text,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readAccess).mockResolvedValue({ canEdit: true });
  vi.mocked(loadSaved).mockResolvedValue(saved);
  vi.mocked(loadSentences).mockResolvedValue([
    { sid: "s1", text: "The partner sends a webhook." },
  ]);
  vi.mocked(saveEdit).mockResolvedValue("saved");
  vi.mocked(loadTarget).mockResolvedValue(null);
  vi.mocked(loadAiPass).mockResolvedValue(null);
  vi.mocked(loadSystemModel).mockResolvedValue(null);
});

describe("parseEditRequest", () => {
  it("keeps the known fields and drops blank lines", () => {
    expect(parseEditRequest({ ...edit, status: "accepted" })).toEqual({
      ...edit,
      attackStory: ["Capture a webhook", "Send it again"],
    });
  });

  it("collapses control characters and spaces", () => {
    expect(
      parseEditRequest({ ...edit, title: "  Replay\u0000of a\n webhook " })
        ?.title,
    ).toBe("Replay of a webhook");
  });

  it.each([
    null,
    "edit",
    { ...edit, threatId: "Not An Id" },
    { ...edit, title: "   " },
    { ...edit, title: "x".repeat(121) },
    { ...edit, mitigation: 7 },
    { ...edit, attackStory: [] },
    { ...edit, attackStory: ["", " "] },
    { ...edit, attackStory: ["a", "b", "c", "d", "e", "f"] },
    { ...edit, attackStory: ["x".repeat(241)] },
    { ...edit, acceptanceCriteria: "One" },
    { ...edit, acceptanceCriteria: [1] },
  ])("rejects %j", (payload) => {
    expect(parseEditRequest(payload)).toBeNull();
  });
});

describe("parseAddRequest", () => {
  it("accepts a full threat", () => {
    expect(parseAddRequest(add)).toEqual({
      ...add,
      attackStory: ["Capture a webhook", "Send it again"],
    });
  });

  it.each([
    { ...add, source: [] },
    { ...add, source: "s1" },
    { ...add, source: ["s1", "s2", "s3", "s4"] },
    { ...add, source: ["1"] },
    { ...add, source: ["s1; DROP TABLE threat"] },
    { ...add, stride: "X" },
    { ...add, likelihood: "certain" },
    { ...add, impact: undefined },
    { ...add, part: "" },
    { ...add, part: "p".repeat(81) },
    { ...add, origin: "rule", title: "" },
  ])("rejects %j", (payload) => {
    expect(parseAddRequest(payload)).toBeNull();
  });
});

describe("editThreat", () => {
  it("saves the edit and tells the page's other macros", async () => {
    const response = await editThreat(context, edit, NOW);
    expect(response.ok).toBe(true);
    expect(saveEdit).toHaveBeenCalledWith(
      "524289",
      { ...edit, attackStory: ["Capture a webhook", "Send it again"] },
      "acct-1",
      NOW,
    );
    expect(announce).toHaveBeenCalledWith("524289", {
      kind: "review",
      threatId: "webhook-replay",
      status: "edited",
    });
  });

  it("refuses people who can't edit the page", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
    await expect(editThreat(context, edit, NOW)).resolves.toEqual({
      ok: false,
      message: EDIT_ONLY,
    });
    expect(saveEdit).not.toHaveBeenCalled();
  });

  it("checks the request before reading anything", async () => {
    const response = await editThreat(context, { ...edit, title: "" }, NOW);
    expect(response.ok).toBe(false);
    expect(readAccess).not.toHaveBeenCalled();
  });

  it.each(["missing", "dismissed", "has_story"] as const)(
    "says why when the store answers %s",
    async (result) => {
      vi.mocked(saveEdit).mockResolvedValue(result);
      const response = await editThreat(context, edit, NOW);
      expect(response.ok).toBe(false);
      expect(announce).not.toHaveBeenCalled();
    },
  );
});

describe("addThreat", () => {
  it("saves a person's threat with its quote and computed severity", async () => {
    const response = await addThreat(context, add, NOW);
    expect(response.ok).toBe(true);
    const [pageId, threat, quotes, version, actor, at] =
      vi.mocked(saveAddedThreat).mock.calls[0] ?? [];
    expect(pageId).toBe("524289");
    expect(threat).toMatchObject({
      part: "Partner webhook",
      stride: "S",
      severity: "High",
      source: ["s1"],
      origin: "person",
      attackStory: ["Capture a webhook", "Send it again"],
    });
    expect(threat?.id).toMatch(/^person-[0-9a-f]{12}$/);
    expect(quotes).toEqual(["The partner sends a webhook."]);
    expect([version, actor, at]).toEqual([4, "acct-1", NOW]);
    expect(announce).toHaveBeenCalledWith("524289", {
      kind: "review",
      threatId: threat?.id,
      status: "accepted",
    });
  });

  it("refuses a threat without a source sentence", async () => {
    const response = await addThreat(context, { ...add, source: [] }, NOW);
    expect(response.ok).toBe(false);
    expect(saveAddedThreat).not.toHaveBeenCalled();
  });

  it("refuses a sentence the page text doesn't have", async () => {
    const response = await addThreat(context, { ...add, source: ["s9"] }, NOW);
    expect(response.ok).toBe(false);
    expect(saveAddedThreat).not.toHaveBeenCalled();
  });

  it("refuses before the first draft", async () => {
    vi.mocked(loadSaved).mockResolvedValue(null);
    const response = await addThreat(context, add, NOW);
    expect(response.ok).toBe(false);
    expect(saveAddedThreat).not.toHaveBeenCalled();
  });

  it("refuses people who can't edit the page", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
    await expect(addThreat(context, add, NOW)).resolves.toEqual({
      ok: false,
      message: EDIT_ONLY,
    });
    expect(saveAddedThreat).not.toHaveBeenCalled();
  });
});
