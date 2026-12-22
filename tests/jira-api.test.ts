import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_STORIES,
  TIME_BUDGET_MS,
  createStories,
} from "../src/api/create-stories";
import { parseJiraTarget, setJiraTarget } from "../src/api/jira-target";
import { EDIT_ONLY } from "../src/api/macro-context";
import type { ReviewedThreat, SavedDraft } from "../src/api/types";
import {
  JiraError,
  StoryRefused,
  checkProject,
  createIssue,
  storyIssueType,
} from "../src/jira/issues";
import { readAccess, readLocation } from "../src/page/read-page";
import { loadDraft } from "../src/store/drafts";
import {
  claimStory,
  loadTarget,
  releaseStory,
  saveStory,
  saveTarget,
} from "../src/store/jira";
import { DEFAULT_SETTINGS, loadSettings } from "../src/store/settings";

vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/read-page")>()),
  readAccess: vi.fn(),
  readLocation: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(() => Promise.resolve([])),
}));
vi.mock("../src/store/ai-jobs", () => ({
  loadAiPass: vi.fn(() => Promise.resolve(null)),
}));
vi.mock("../src/store/system-model", () => ({
  loadSystemModel: vi.fn(() => Promise.resolve(null)),
}));
vi.mock("../src/store/jira", () => ({
  loadTarget: vi.fn(),
  saveTarget: vi.fn(),
  saveStory: vi.fn(),
  claimStory: vi.fn(),
  releaseStory: vi.fn(),
}));
vi.mock("../src/store/settings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/store/settings")>();
  return {
    ...actual,
    loadSettings: vi.fn(() => Promise.resolve(actual.DEFAULT_SETTINGS)),
  };
});
vi.mock("../src/jira/issues", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/jira/issues")>()),
  checkProject: vi.fn(),
  storyIssueType: vi.fn(),
  createIssue: vi.fn(),
}));

const context = {
  accountId: "acct-1",
  extension: { content: { id: "524289", type: "page" } },
};
const NOW = new Date("2026-11-08T12:00:00Z");
const target = { projectKey: "SBX", epicKey: "SBX-4" };

const threat = (
  id: string,
  status: ReviewedThreat["review"]["status"],
  story: ReviewedThreat["story"] = null,
): ReviewedThreat => ({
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
    status,
    dismissReason: null,
    reviewedBy: status === "draft" ? null : "acct-1",
    reviewedAt: null,
  },
  current: true,
  story,
});

const draftWith = (threats: ReviewedThreat[]): SavedDraft => ({
  pageTitle: "Design",
  pageVersion: 3,
  notes: [],
  threats,
});

let nextIssue = 0;

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  nextIssue = 0;
  vi.mocked(readAccess).mockResolvedValue({ canEdit: true });
  vi.mocked(readLocation).mockResolvedValue({
    title: "Design",
    url: "https://example.net/wiki/spaces/SBX/pages/524289",
  });
  vi.mocked(loadTarget).mockResolvedValue(target);
  vi.mocked(storyIssueType).mockResolvedValue("10004");
  // Like the story table's key: one claim per page and threat.
  const claims = new Set<string>();
  vi.mocked(claimStory).mockImplementation((pageId, threatId) => {
    const key = `${pageId}/${threatId}`;
    const free = !claims.has(key);
    claims.add(key);
    return Promise.resolve(free);
  });
  vi.mocked(createIssue).mockImplementation(() => {
    nextIssue += 1;
    return Promise.resolve({ id: `100${nextIssue}`, key: `SBX-${nextIssue}` });
  });
});

describe("parseJiraTarget", () => {
  it("trims and upper-cases what people type", () => {
    expect(
      parseJiraTarget({ projectKey: " sbx ", epicKey: " sbx-4 " }),
    ).toEqual({ projectKey: "SBX", epicKey: "SBX-4" });
  });

  it("takes an empty epic as none", () => {
    expect(parseJiraTarget({ projectKey: "SBX", epicKey: "" })).toEqual({
      projectKey: "SBX",
      epicKey: null,
    });
  });

  it.each([
    [{ projectKey: "", epicKey: "" }],
    [{ projectKey: "1AB", epicKey: "" }],
    [{ projectKey: "SB X", epicKey: "" }],
    [{ projectKey: "SBX/../ADMIN", epicKey: "" }],
    [{ projectKey: "SBX" }],
    [null],
  ])("refuses a bad project key: %j", (payload) => {
    expect(typeof parseJiraTarget(payload)).toBe("string");
  });

  it.each(["SBX", "SBX-0", "SBX-x", "SBX-1/2"])(
    "refuses a bad epic key: %s",
    (epicKey) => {
      expect(typeof parseJiraTarget({ projectKey: "SBX", epicKey })).toBe(
        "string",
      );
    },
  );

  it("refuses an epic in another project", () => {
    expect(parseJiraTarget({ projectKey: "SBX", epicKey: "ACME-4" })).toBe(
      "The epic has to be in the same Jira project as the stories.",
    );
  });
});

describe("setJiraTarget", () => {
  it("checks the project as the user, then saves it", async () => {
    vi.mocked(loadDraft).mockResolvedValue(null);
    const response = await setJiraTarget(
      context,
      { projectKey: "sbx", epicKey: "" },
      NOW,
    );
    expect(checkProject).toHaveBeenCalledWith("SBX");
    expect(saveTarget).toHaveBeenCalledWith(
      "524289",
      { projectKey: "SBX", epicKey: null },
      "acct-1",
      NOW,
    );
    expect(response.ok).toBe(true);
  });

  it("shows Jira's refusal and saves nothing", async () => {
    vi.mocked(checkProject).mockRejectedValue(new JiraError("No project."));
    await expect(
      setJiraTarget(context, { projectKey: "NOPE", epicKey: "" }),
    ).resolves.toEqual({ ok: false, message: "No project." });
    expect(saveTarget).not.toHaveBeenCalled();
  });

  it("refuses people who can't edit the page", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
    await expect(
      setJiraTarget(context, { projectKey: "SBX", epicKey: "" }),
    ).resolves.toEqual({ ok: false, message: EDIT_ONLY });
    expect(checkProject).not.toHaveBeenCalled();
  });
});

describe("createStories", () => {
  it("makes one story per threat when two clicks come at the same time", async () => {
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([threat("a", "accepted"), threat("b", "accepted")]),
    );
    const [first, second] = await Promise.all([
      createStories(context, NOW),
      createStories(context, NOW),
    ]);
    expect(createIssue).toHaveBeenCalledTimes(2);
    expect(
      vi
        .mocked(createIssue)
        .mock.calls.map(([story]) => story.summary)
        .sort(),
    ).toEqual(["Threat a", "Threat b"]);
    expect(saveStory).toHaveBeenCalledTimes(2);
    // Neither click asks for another: the other one is making the rest.
    for (const response of [first, second]) {
      expect(response).toMatchObject({ ok: true });
      expect(JSON.stringify(response)).not.toMatch(/click again/);
    }
  });

  it("lets go of the claim when Jira doesn't create the story", async () => {
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([threat("a", "accepted"), threat("b", "accepted")]),
    );
    vi.mocked(createIssue)
      .mockRejectedValueOnce(new StoryRefused("Jira refused the story: nope"))
      .mockRejectedValueOnce(new JiraError("Jira is down."));
    await createStories(context, NOW);
    expect(releaseStory).toHaveBeenCalledTimes(2);
    expect(releaseStory).toHaveBeenCalledWith("524289", "a");
    expect(releaseStory).toHaveBeenCalledWith("524289", "b");
    expect(saveStory).not.toHaveBeenCalled();
  });

  it("creates a story for each accepted threat without one", async () => {
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([
        threat("a", "accepted"),
        threat("b", "draft"),
        threat("c", "dismissed"),
        threat("d", "accepted", {
          id: "10099",
          key: "SBX-99",
          status: "new",
          statusName: null,
        }),
        threat("e", "accepted"),
      ]),
    );
    const response = await createStories(context, NOW);
    expect(createIssue).toHaveBeenCalledTimes(2);
    expect(createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        projectKey: "SBX",
        issueTypeId: "10004",
        epicKey: "SBX-4",
        summary: "Threat a",
      }),
    );
    expect(saveStory).toHaveBeenCalledWith(
      "524289",
      "a",
      { id: "1001", key: "SBX-1" },
      "acct-1",
      NOW,
    );
    expect(saveStory).toHaveBeenCalledWith(
      "524289",
      "e",
      { id: "1002", key: "SBX-2" },
      "acct-1",
      NOW,
    );
    expect(response).toMatchObject({
      ok: true,
      notice: "Created 2 stories: SBX-1, SBX-2.",
    });
  });

  it(`creates at most ${String(MAX_STORIES)} stories a click`, async () => {
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith(
        Array.from({ length: MAX_STORIES + 3 }, (_, i) =>
          threat(`t${String(i)}`, "accepted"),
        ),
      ),
    );
    const response = await createStories(context, NOW);
    expect(createIssue).toHaveBeenCalledTimes(MAX_STORIES);
    expect(response).toMatchObject({
      notice: `Created ${String(MAX_STORIES)} stories: SBX-1, SBX-2, SBX-3 and ${String(MAX_STORIES - 3)} others. 3 more to create; click again.`,
    });
  });

  it("stops starting stories when time runs short", async () => {
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([threat("a", "accepted"), threat("b", "accepted")]),
    );
    const times = [0, 0, TIME_BUDGET_MS + 1];
    const response = await createStories(
      context,
      NOW,
      () => times.shift() ?? 0,
    );
    expect(createIssue).toHaveBeenCalledTimes(1);
    expect(response).toMatchObject({
      notice: "Created 1 story: SBX-1. 1 more to create; click again.",
    });
  });

  it("keeps the stories made before Jira refused one, and says why", async () => {
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([threat("a", "accepted"), threat("b", "accepted")]),
    );
    vi.mocked(createIssue)
      .mockResolvedValueOnce({ id: "1001", key: "SBX-1" })
      .mockRejectedValueOnce(new JiraError("Jira refused the story: nope"));
    const response = await createStories(context, NOW);
    expect(saveStory).toHaveBeenCalledTimes(1);
    expect(response).toMatchObject({
      ok: true,
      notice:
        "Created 1 story: SBX-1. 1 still to create. Jira refused the story: nope",
    });
  });

  it("creates the rest when Jira refuses some stories, and lists each one", async () => {
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([
        threat("a", "accepted"),
        threat("b", "accepted"),
        threat("c", "accepted"),
      ]),
    );
    vi.mocked(createIssue)
      .mockRejectedValueOnce(
        new StoryRefused("Jira refused the story: components: required"),
      )
      .mockResolvedValueOnce({ id: "1002", key: "SBX-2" })
      .mockRejectedValueOnce(
        new StoryRefused("Jira refused the story: labels: required"),
      );
    const response = await createStories(context, NOW);
    expect(createIssue).toHaveBeenCalledTimes(3);
    expect(saveStory).toHaveBeenCalledTimes(1);
    expect(saveStory).toHaveBeenCalledWith(
      "524289",
      "b",
      { id: "1002", key: "SBX-2" },
      "acct-1",
      NOW,
    );
    expect(response).toMatchObject({
      ok: true,
      notice: "Created 1 story: SBX-2. Jira refused 2 stories; see why below.",
      refused: {
        projectKey: "SBX",
        stories: [
          {
            threatId: "a",
            title: "Threat a",
            reason: "Jira refused the story: components: required",
          },
          {
            threatId: "c",
            title: "Threat c",
            reason: "Jira refused the story: labels: required",
          },
        ],
      },
    });
  });

  it("says how many are left when Jira refuses some and time runs short", async () => {
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([
        threat("a", "accepted"),
        threat("b", "accepted"),
        threat("c", "accepted"),
      ]),
    );
    vi.mocked(createIssue).mockRejectedValueOnce(
      new StoryRefused("Jira refused the story: nope"),
    );
    const times = [0, 0, 0, TIME_BUDGET_MS + 1];
    const response = await createStories(
      context,
      NOW,
      () => times.shift() ?? 0,
    );
    expect(createIssue).toHaveBeenCalledTimes(2);
    expect(response).toMatchObject({
      notice:
        "Created 1 story: SBX-1. Jira refused 1 story; see why below. 1 more to create; click again.",
    });
  });

  it("asks for a Jira project first", async () => {
    vi.mocked(loadTarget).mockResolvedValue(null);
    const response = await createStories(context, NOW);
    expect(response).toEqual({
      ok: false,
      message: "Choose a Jira project for this page's stories first.",
    });
    expect(createIssue).not.toHaveBeenCalled();
  });

  it("says when there is nothing to create", async () => {
    vi.mocked(loadDraft).mockResolvedValue(draftWith([threat("a", "draft")]));
    const response = await createStories(context, NOW);
    expect(response.ok).toBe(false);
    expect(storyIssueType).not.toHaveBeenCalled();
  });

  it("refuses people who can't edit the page", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
    await expect(createStories(context, NOW)).resolves.toEqual({
      ok: false,
      message: EDIT_ONLY,
    });
    expect(loadTarget).not.toHaveBeenCalled();
  });

  it("passes platform errors through, so Forge can ask for consent", async () => {
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([threat("a", "accepted")]),
    );
    vi.mocked(createIssue).mockRejectedValue(new Error("needs consent"));
    await expect(createStories(context, NOW)).rejects.toThrow("needs consent");
  });
});

describe("createStories with Rebar settings", () => {
  const withSeverity = (
    id: string,
    severity: ReviewedThreat["severity"],
  ): ReviewedThreat => ({ ...threat(id, "accepted"), severity });

  it("uses the settings project, with no epic, when the page has none", async () => {
    vi.mocked(loadTarget).mockResolvedValue(null);
    vi.mocked(loadSettings).mockResolvedValue({
      ...DEFAULT_SETTINGS,
      projectKey: "SEC",
    });
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([threat("a", "accepted")]),
    );
    const response = await createStories(context, NOW);
    expect(createIssue).toHaveBeenCalledWith(
      expect.objectContaining({ projectKey: "SEC", epicKey: null }),
    );
    expect(response.ok).toBe(true);
  });

  it("keeps the page's own project over the settings project", async () => {
    vi.mocked(loadSettings).mockResolvedValue({
      ...DEFAULT_SETTINGS,
      projectKey: "SEC",
    });
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([threat("a", "accepted")]),
    );
    await createStories(context, NOW);
    expect(createIssue).toHaveBeenCalledWith(
      expect.objectContaining({ projectKey: "SBX", epicKey: "SBX-4" }),
    );
  });

  it("uses the page's story type, else the settings one", async () => {
    vi.mocked(loadSettings).mockResolvedValue({
      ...DEFAULT_SETTINGS,
      issueType: "Task",
    });
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([threat("a", "accepted")]),
    );
    await createStories(context, NOW);
    expect(storyIssueType).toHaveBeenLastCalledWith("SBX", "Task");
    vi.mocked(loadTarget).mockResolvedValue({ ...target, issueType: "Bug" });
    await createStories(context, NOW);
    expect(storyIssueType).toHaveBeenLastCalledWith("SBX", "Bug");
  });

  it("skips accepted threats below the lowest severity and says how many", async () => {
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([
        withSeverity("low", "Low"),
        withSeverity("medium", "Medium"),
        withSeverity("critical", "Critical"),
      ]),
    );
    const response = await createStories(context, NOW);
    expect(createIssue).toHaveBeenCalledTimes(2);
    expect(response).toMatchObject({
      ok: true,
      notice:
        "Created 2 stories: SBX-1, SBX-2. Skipped 1 accepted threat below Medium, the lowest severity in Rebar settings.",
    });
  });

  it("says why when every accepted threat is below the lowest severity", async () => {
    vi.mocked(loadSettings).mockResolvedValue({
      ...DEFAULT_SETTINGS,
      minSeverity: "Critical",
    });
    vi.mocked(loadDraft).mockResolvedValue(
      draftWith([withSeverity("a", "High"), withSeverity("b", "Low")]),
    );
    await expect(createStories(context, NOW)).resolves.toEqual({
      ok: false,
      message:
        "Skipped 2 accepted threats below Critical, the lowest severity in Rebar settings.",
    });
    expect(createIssue).not.toHaveBeenCalled();
  });
});
