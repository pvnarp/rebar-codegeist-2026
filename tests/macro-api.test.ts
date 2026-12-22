import { beforeEach, describe, expect, it, vi } from "vitest";
import { draftThreats, startFirstDraft } from "../src/api/draft-threats";
import { liveChannel } from "../src/api/live-channel";
import { loadDraft } from "../src/api/load-draft";
import { EDIT_ONLY } from "../src/api/macro-context";
import { parseReviewRequest, reviewThreat } from "../src/api/review-threat";
import type { SavedDraft } from "../src/api/types";
import { PageReadError, readAccess, readPage } from "../src/page/read-page";
import {
  loadDraft as loadSaved,
  loadSentences,
  saveDraft,
} from "../src/store/drafts";
import { queueAiPass } from "../src/draft/ai-job";
import { textHash } from "../src/draft/text-hash";
import type { SavedSystemModel } from "../src/extract/model";
import { ForgeSQLAPIError } from "@forge/sql";
import { loadAiPass } from "../src/store/ai-jobs";
import { loadTarget } from "../src/store/jira";
import { saveReview } from "../src/store/reviews";
import { loadSystemModel } from "../src/store/system-model";
import { announce, liveChannelFor } from "../src/live/page-channel";

vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/read-page")>()),
  readPage: vi.fn(),
  readAccess: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(),
  saveDraft: vi.fn(),
}));
vi.mock("../src/store/reviews", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/store/reviews")>()),
  saveReview: vi.fn(),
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

const context = {
  accountId: "acct-1",
  extension: { content: { id: "524289", type: "page" } },
};
const NOW = new Date("2026-11-08T12:00:00Z");
const saved: SavedDraft = {
  pageTitle: "Design",
  pageVersion: 1,
  threats: [],
  notes: [],
};
const sentences = [{ sid: "s1", text: "The partner sends a webhook." }];
const page = {
  title: "Design",
  version: 1,
  doc: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "The partner sends a webhook." }],
      },
    ],
  },
};

/** A body hash as the macro sends it back. */
const HASH = "a".repeat(64);

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(readAccess).mockResolvedValue({ canEdit: true });
  vi.mocked(loadSaved).mockResolvedValue(saved);
  vi.mocked(loadSentences).mockResolvedValue(sentences);
  vi.mocked(readPage).mockResolvedValue(page);
  vi.mocked(saveReview).mockResolvedValue("saved");
  vi.mocked(loadTarget).mockResolvedValue(null);
  vi.mocked(loadAiPass).mockResolvedValue(null);
  vi.mocked(queueAiPass).mockResolvedValue("queued");
  vi.mocked(loadSystemModel).mockResolvedValue(null);
  vi.mocked(liveChannelFor).mockResolvedValue({
    channel: "rebar-page-524289",
    token: "jwt",
  });
});

describe("the page and person in the context", () => {
  it("checks access to the page named by the context", async () => {
    await expect(loadDraft(context)).resolves.toEqual({
      ok: true,
      state: {
        draft: saved,
        sentences,
        ai: null,
        model: null,
        secondLook: null,
        jira: null,
        canEdit: true,
      },
    });
    expect(readAccess).toHaveBeenCalledWith("page", "524289");
  });

  it("returns no sentences before the first draft", async () => {
    vi.mocked(loadSaved).mockResolvedValue(null);
    await expect(loadDraft(context)).resolves.toEqual({
      ok: true,
      state: {
        draft: null,
        sentences: [],
        ai: null,
        model: null,
        secondLook: null,
        jira: null,
        canEdit: true,
      },
    });
    expect(loadSentences).not.toHaveBeenCalled();
    expect(loadSystemModel).not.toHaveBeenCalled();
  });

  const modelOf = (hash: string): SavedSystemModel => ({
    status: "ready",
    textHash: hash,
    message: null,
    model: {
      components: [
        {
          id: "c1",
          name: "Partner",
          kind: "external",
          boundary: null,
          source: ["s1"],
        },
      ],
      flows: [],
      boundaries: [],
      assumptions: [],
    },
  });

  it("returns the system model made from the text the draft read", async () => {
    const model = modelOf(textHash({ pageTitle: "Design", sentences }));
    vi.mocked(loadSystemModel).mockResolvedValue(model);
    const response = await loadDraft(context);
    expect(response.ok && response.state.model).toEqual(model);
  });

  it("leaves out a system model made from older text", async () => {
    vi.mocked(loadSystemModel).mockResolvedValue(modelOf("f".repeat(64)));
    const response = await loadDraft(context);
    expect(response.ok && response.state.model).toBeNull();
  });

  it("reads blog posts as blog posts", async () => {
    await loadDraft({
      ...context,
      extension: { content: { id: "7", type: "blogpost" } },
    });
    expect(readAccess).toHaveBeenCalledWith("blogpost", "7");
  });

  it.each([
    {},
    { accountId: "acct-1", extension: { content: { id: "../admin" } } },
    { extension: context.extension },
    { accountId: "", extension: context.extension },
  ])("refuses a context without a page and account: %j", async (bad) => {
    const response = await loadDraft(bad);
    expect(response.ok).toBe(false);
    expect(readAccess).not.toHaveBeenCalled();
  });

  it("turns a Confluence refusal into a message", async () => {
    vi.mocked(readAccess).mockRejectedValue(new PageReadError("No access."));
    await expect(loadDraft(context)).resolves.toEqual({
      ok: false,
      message: "No access.",
    });
  });

  it("passes platform errors through, so Forge can ask for consent", async () => {
    vi.mocked(readAccess).mockRejectedValue(new Error("needs consent"));
    await expect(loadDraft(context)).rejects.toThrow("needs consent");
  });

  it("says what happened when Rebar's own database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(loadAiPass).mockRejectedValue(
      new ForgeSQLAPIError(
        { status: 400, statusText: "Bad Request", traceId: null },
        {
          code: "SQL_EXECUTION_ERROR",
          message: "Unknown SQL execution error",
          context: { debug: { code: "ER_BAD_FIELD_ERROR", errno: 1054 } },
        },
      ),
    );
    await expect(loadDraft(context)).resolves.toEqual({
      ok: false,
      message:
        "Rebar couldn't read its saved threats for this page. Reload in a minute. If it keeps happening, ask your Confluence admin to check Rebar.",
    });
  });
});

describe("startFirstDraft", () => {
  it("drafts a new page through the Draft path, as the person", async () => {
    await expect(startFirstDraft("9001", "acct-1", NOW)).resolves.toBe(true);
    expect(readAccess).toHaveBeenCalledWith("page", "9001");
    expect(saveDraft).toHaveBeenCalledWith(
      "9001",
      expect.anything(),
      "acct-1",
      NOW,
    );
    expect(queueAiPass).toHaveBeenCalledWith(
      "9001",
      expect.anything(),
      "acct-1",
      NOW,
    );
  });

  it("says it didn't start, without throwing, when the draft fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(readAccess).mockRejectedValue(new Error("down"));
    await expect(startFirstDraft("9001", "acct-1", NOW)).resolves.toBe(false);
  });

  it.each(["capped", "page-capped", "cooldown", "too-long", "skipped"])(
    "says only the rule pack drafted when the AI pass is %s",
    async (request) => {
      vi.mocked(queueAiPass).mockResolvedValue(request as "capped");
      await expect(startFirstDraft("9001", "acct-1", NOW)).resolves.toBe(
        "rules",
      );
    },
  );

  it("says only the rule pack drafted when queuing the AI pass fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(queueAiPass).mockRejectedValue(new Error("no queue"));
    await expect(startFirstDraft("9001", "acct-1", NOW)).resolves.toBe("rules");
  });
});

describe("draftThreats", () => {
  it("asks for an AI pass after saving the rule-pack draft", async () => {
    await draftThreats(context, NOW);
    expect(queueAiPass).toHaveBeenCalledWith(
      "524289",
      expect.objectContaining({ pageVersion: 1 }),
      "acct-1",
      NOW,
    );
  });

  it("shows the site cap on the AI pass, with no second line", async () => {
    vi.mocked(queueAiPass).mockResolvedValue("capped");
    const capped = {
      status: "failed" as const,
      threatCount: 0,
      message:
        "Rebar has used today's AI drafts for this site. The rule pack's threats are below, and AI drafting starts again tomorrow.",
      startedAt: "2026-11-11T12:00:00.000Z",
      runsLeft: 0,
    };
    vi.mocked(loadAiPass).mockResolvedValue(capped);
    const response = await draftThreats(context, NOW);
    expect(response.ok && response.state.ai).toEqual(capped);
    expect(response.ok && response.notice).toBeUndefined();
  });

  it("says plainly when the page's cooldown kept the AI pass from starting", async () => {
    vi.mocked(queueAiPass).mockResolvedValue("cooldown");
    const response = await draftThreats(context, NOW);
    expect(response.ok && response.notice).toMatch(
      /less than 2 minutes ago.*rule pack's threats are below/,
    );
  });

  it("says plainly when the page has used its AI runs for the day", async () => {
    vi.mocked(queueAiPass).mockResolvedValue("page-capped");
    const response = await draftThreats(context, NOW);
    expect(response.ok && response.notice).toMatch(
      /used its 5 AI drafts for today.*starts again tomorrow/,
    );
  });

  it("still returns the draft when asking for an AI pass fails", async () => {
    vi.mocked(queueAiPass).mockRejectedValue(new Error("no queue"));
    await expect(draftThreats(context, NOW)).resolves.toMatchObject({
      ok: true,
    });
  });

  it("drafts the page and saves it under the person's account", async () => {
    const response = await draftThreats(context, NOW);
    expect(readPage).toHaveBeenCalledWith("page", "524289");
    expect(saveDraft).toHaveBeenCalledWith(
      "524289",
      expect.objectContaining({ pageVersion: 1 }),
      "acct-1",
      NOW,
    );
    expect(response.ok).toBe(true);
  });

  it("refuses people who can't edit the page", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
    await expect(draftThreats(context)).resolves.toEqual({
      ok: false,
      message: EDIT_ONLY,
    });
    expect(readPage).not.toHaveBeenCalled();
    expect(saveDraft).not.toHaveBeenCalled();
  });
});

describe("reviewThreat", () => {
  it("saves a valid decision and returns the new state", async () => {
    const request = {
      threatId: "self-approval",
      decision: "accept",
      bodyHash: HASH,
    };
    const response = await reviewThreat(context, request, NOW);
    expect(saveReview).toHaveBeenCalledWith("524289", request, "acct-1", NOW);
    expect(response.ok).toBe(true);
  });

  it("refuses people who can't edit the page", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
    const response = await reviewThreat(context, {
      threatId: "self-approval",
      decision: "accept",
      bodyHash: HASH,
    });
    expect(response).toEqual({ ok: false, message: EDIT_ONLY });
    expect(saveReview).not.toHaveBeenCalled();
  });

  it("says when the threat is gone", async () => {
    vi.mocked(saveReview).mockResolvedValue("missing");
    const response = await reviewThreat(context, {
      threatId: "self-approval",
      decision: "accept",
      bodyHash: HASH,
    });
    expect(response.ok).toBe(false);
    expect(announce).not.toHaveBeenCalled();
  });

  it.each([
    [
      { threatId: "self-approval", decision: "accept", bodyHash: HASH },
      "accepted",
    ],
    [
      { threatId: "self-approval", decision: "dismiss", reason: "duplicate" },
      "dismissed",
    ],
    [{ threatId: "self-approval", decision: "reopen" }, "draft"],
  ])("tells the page's other macros about %j", async (request, status) => {
    await reviewThreat(context, request, NOW);
    expect(announce).toHaveBeenCalledWith("524289", {
      kind: "review",
      threatId: "self-approval",
      status,
    });
  });

  it("tells nobody when the reviewer can't edit", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
    await reviewThreat(context, {
      threatId: "x",
      decision: "accept",
      bodyHash: HASH,
    });
    expect(announce).not.toHaveBeenCalled();
  });

  it("refuses an accept of text that changed since the reviewer loaded it", async () => {
    vi.mocked(saveReview).mockResolvedValue("changed");
    const response = await reviewThreat(context, {
      threatId: "self-approval",
      decision: "accept",
      bodyHash: HASH,
    });
    expect(response).toEqual({
      ok: false,
      message:
        "That threat's text changed since you loaded it. Reload to read the new text, then review it again.",
    });
    expect(announce).not.toHaveBeenCalled();
  });

  it("checks the request before reading anything", async () => {
    const response = await reviewThreat(context, { decision: "accept" });
    expect(response.ok).toBe(false);
    expect(readAccess).not.toHaveBeenCalled();
  });
});

describe("liveChannel", () => {
  it("gives the page's channel to a person who can read it", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
    await expect(liveChannel(context)).resolves.toEqual({
      ok: true,
      live: { channel: "rebar-page-524289", token: "jwt" },
    });
    expect(readAccess).toHaveBeenCalledWith("page", "524289");
    expect(liveChannelFor).toHaveBeenCalledWith("524289");
  });

  it("signs nothing for a person who can't read the page", async () => {
    vi.mocked(readAccess).mockRejectedValue(new PageReadError("No access."));
    await expect(liveChannel(context)).resolves.toEqual({
      ok: false,
      message: "No access.",
    });
    expect(liveChannelFor).not.toHaveBeenCalled();
  });

  it("signs nothing without a saved page in the context", async () => {
    const response = await liveChannel({ accountId: "acct-1" });
    expect(response.ok).toBe(false);
    expect(liveChannelFor).not.toHaveBeenCalled();
  });

  it("says live updates are off when Realtime refuses", async () => {
    vi.mocked(liveChannelFor).mockResolvedValue(null);
    const response = await liveChannel(context);
    expect(response.ok).toBe(false);
  });
});

describe("parseReviewRequest", () => {
  it.each([
    { threatId: "self-approval", decision: "accept", bodyHash: HASH },
    { threatId: "self-approval", decision: "reopen" },
    { threatId: "self-approval", decision: "dismiss", reason: "duplicate" },
  ])("accepts %j", (payload) => {
    expect(parseReviewRequest(payload)).toEqual(payload);
  });

  it("keeps only the known fields", () => {
    expect(
      parseReviewRequest({
        threatId: "self-approval",
        decision: "accept",
        bodyHash: HASH,
        pageId: "1",
      }),
    ).toEqual({
      threatId: "self-approval",
      decision: "accept",
      bodyHash: HASH,
    });
  });

  it.each([
    null,
    "accept",
    { decision: "accept" },
    { threatId: "Self Approval", decision: "accept" },
    { threatId: "a".repeat(65), decision: "accept" },
    { threatId: "self-approval", decision: "accept" },
    { threatId: "self-approval", decision: "accept", bodyHash: "" },
    { threatId: "self-approval", decision: "accept", bodyHash: "abc" },
    { threatId: "self-approval", decision: "delete" },
    { threatId: "self-approval", decision: "dismiss" },
    { threatId: "self-approval", decision: "dismiss", reason: "boring" },
  ])("rejects %j", (payload) => {
    expect(parseReviewRequest(payload)).toBeNull();
  });
});
