import { beforeEach, describe, expect, it, vi } from "vitest";
import { stateOf } from "../src/api/macro-context";
import {
  PAGE_TEXT_NOTICE,
  reviewStatusAction,
  threatStoriesAction,
} from "../src/api/rovo";
import type {
  AiPass,
  MacroResponse,
  ReviewedThreat,
  Story,
} from "../src/api/types";
import { PageReadError, readAccess } from "../src/page/read-page";

// The real loadDraft and withPage run, so the page read check is the one
// every other action goes through. Only the saved state is faked.
vi.mock("../src/api/macro-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/api/macro-context")>()),
  stateOf: vi.fn(),
}));
// Drafting isn't under test, and its AI client needs the Forge runtime.
vi.mock("../src/api/draft-threats", () => ({ draftThreats: vi.fn() }));
vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/read-page")>()),
  readAccess: vi.fn(),
}));

const onPage = {
  context: { confluence: { contentId: "524289", resourceType: "page" } },
};
const context = { principal: { accountId: "acct-1" } };

const threat = (
  id: string,
  status: ReviewedThreat["review"]["status"],
  story: ReviewedThreat["story"] = null,
  reviewedAt: string | null = null,
): ReviewedThreat => ({
  id,
  part: "Refunds API",
  stride: "T",
  title: `Threat ${id}`,
  attackStory: ["Step one"],
  likelihood: { level: "medium", why: "Because" },
  impact: { level: "high", why: "Because" },
  severity: "High",
  source: ["s1"],
  mitigation: "Fix it",
  acceptanceCriteria: ["It is fixed"],
  origin: "rule",
  quotes: ["The page says so."],
  review: { status, dismissReason: null, reviewedBy: null, reviewedAt },
  current: true,
  story,
});

const withThreats = (
  threats: ReviewedThreat[] | null,
  ai: AiPass | null = null,
): MacroResponse => ({
  ok: true,
  state: {
    draft:
      threats === null
        ? null
        : { pageTitle: "Design", pageVersion: 2, notes: [], threats },
    sentences: [],
    ai,
    model: null,
    secondLook: null,
    jira: null,
    canEdit: false,
  },
});

const story = (
  key: string,
  status: Story["status"],
  statusName: string | null,
): Story => ({ id: `id-${key}`, key, status, statusName });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
});

describe("threatStoriesAction", () => {
  it("lists the story made from a threat, as a reader", async () => {
    vi.mocked(stateOf).mockResolvedValue(
      withThreats([
        threat("a", "draft"),
        threat("b", "accepted", story("SBX-1", "indeterminate", "In Review")),
      ]),
    );
    const result = await threatStoriesAction(
      { ...onPage, threatId: "b" },
      context,
    );
    expect(readAccess).toHaveBeenCalledWith("page", "524289");
    expect(result).toEqual({
      threatId: "b",
      title: "Threat b",
      status: "in Jira",
      stories: [
        { key: "SBX-1", status: "in progress", jiraStatus: "In Review" },
      ],
      notice: PAGE_TEXT_NOTICE,
    });
  });

  it("names a done story done", async () => {
    vi.mocked(stateOf).mockResolvedValue(
      withThreats([threat("b", "accepted", story("SBX-2", "done", "Done"))]),
    );
    const result = await threatStoriesAction(
      { ...onPage, threatId: "b" },
      context,
    );
    expect(result).toMatchObject({
      status: "done",
      stories: [{ key: "SBX-2", status: "done", jiraStatus: "Done" }],
    });
  });

  it("returns no stories, and says why, for a threat without one", async () => {
    vi.mocked(stateOf).mockResolvedValue(withThreats([threat("a", "draft")]));
    const result = await threatStoriesAction(
      { ...onPage, threatId: "a" },
      context,
    );
    expect(result).toMatchObject({ stories: [], status: "to review" });
    expect((result as { note: string }).note).toContain("No Jira story yet");
  });

  it("refuses a caller who can't read the page", async () => {
    vi.mocked(readAccess).mockRejectedValue(new PageReadError("No access."));
    await expect(
      threatStoriesAction({ ...onPage, threatId: "a" }, context),
    ).resolves.toEqual({ message: "No access." });
    expect(stateOf).not.toHaveBeenCalled();
  });

  it("refuses a caller with no account, before reading the page", async () => {
    const result = await threatStoriesAction({ ...onPage, threatId: "a" }, {});
    expect(result).toHaveProperty("message");
    expect(readAccess).not.toHaveBeenCalled();
    expect(stateOf).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "a b", "x".repeat(65), "<script>"])(
    "asks which threat for the id %j, without reading the page",
    async (threatId) => {
      const result = await threatStoriesAction(
        { ...onPage, threatId },
        context,
      );
      expect(result).toEqual({
        message: "Say which threat, by its id from the list.",
      });
      expect(readAccess).not.toHaveBeenCalled();
    },
  );

  it("says when the threat isn't on the page", async () => {
    vi.mocked(stateOf).mockResolvedValue(withThreats([threat("a", "draft")]));
    const result = await threatStoriesAction(
      { ...onPage, threatId: "zz" },
      context,
    );
    expect((result as { message: string }).message).toContain("no threat zz");
  });

  it("asks for a page when there is none", async () => {
    const result = await threatStoriesAction({ threatId: "a" }, context);
    expect(result).toHaveProperty("message");
    expect(readAccess).not.toHaveBeenCalled();
  });
});

describe("reviewStatusAction", () => {
  it("counts decisions, stories and the AI pass", async () => {
    vi.mocked(stateOf).mockResolvedValue(
      withThreats(
        [
          threat("a", "draft"),
          threat(
            "b",
            "accepted",
            story("SBX-1", "indeterminate", "In Review"),
            "2026-12-08T10:00:00.000Z",
          ),
          threat(
            "c",
            "edited",
            story("SBX-2", "done", "Done"),
            "2026-12-09T09:00:00.000Z",
          ),
          threat("d", "dismissed", null, "2026-12-07T08:00:00.000Z"),
          { ...threat("e", "draft"), current: false },
        ],
        { status: "done", threatCount: 2, message: null },
      ),
    );
    const result = await reviewStatusAction(onPage, context);
    expect(readAccess).toHaveBeenCalledWith("page", "524289");
    expect(result).toEqual({
      progress: "in progress",
      total: 5,
      accepted: 2,
      dismissed: 1,
      undecided: 1,
      storiesCreated: 2,
      storiesDone: 1,
      lastDecisionAt: "Dec 9, 2026",
      aiPass: "done",
      note: "Use ship-check to ask whether the page can ship.",
    });
  });

  it("is not started before any decision", async () => {
    vi.mocked(stateOf).mockResolvedValue(
      withThreats([threat("a", "draft"), threat("b", "draft")]),
    );
    await expect(reviewStatusAction(onPage, context)).resolves.toMatchObject({
      progress: "not started",
      undecided: 2,
      lastDecisionAt: null,
      aiPass: "not run",
    });
  });

  it("is complete when no current risk waits on a decision", async () => {
    vi.mocked(stateOf).mockResolvedValue(
      withThreats([
        threat("a", "dismissed"),
        { ...threat("b", "draft"), current: false },
      ]),
    );
    await expect(reviewStatusAction(onPage, context)).resolves.toMatchObject({
      progress: "complete",
      undecided: 0,
    });
  });

  it("says when the page has no threat model", async () => {
    vi.mocked(stateOf).mockResolvedValue(withThreats(null));
    const result = await reviewStatusAction(onPage, context);
    expect((result as { message: string }).message).toContain(
      "no threat model",
    );
  });

  it("refuses a caller who can't read the page", async () => {
    vi.mocked(readAccess).mockRejectedValue(
      new PageReadError("You don't have permission to read this page.", 403),
    );
    await expect(reviewStatusAction(onPage, context)).resolves.toEqual({
      message: "You don't have permission to read this page.",
    });
    expect(stateOf).not.toHaveBeenCalled();
  });

  it("uses the page the user is on over a page id input", async () => {
    vi.mocked(stateOf).mockResolvedValue(withThreats([]));
    await reviewStatusAction({ ...onPage, pageId: "999" }, context);
    expect(readAccess).toHaveBeenCalledWith("page", "524289");
  });
});
