import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_ONLY,
  loadSettingsFor,
  parseSettings,
  saveSettingsFor,
} from "../src/api/settings";
import {
  SAMPLES,
  SAMPLE_TITLE,
  createPastedPage,
  createSamplePage,
  loadWelcome,
} from "../src/api/welcome";
import {
  JiraError,
  checkProject,
  isJiraAdmin,
  listProjects,
  storyIssueType,
} from "../src/jira/issues";
import {
  ConfluenceError,
  MAX_PASTE,
  createPage,
  listSpaces,
  rebarMacro,
} from "../src/page/sample-page";
import {
  lastStoryProject,
  saveTarget,
  saveTargetIssueType,
} from "../src/store/jira";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
} from "../src/store/settings";

vi.mock("../src/jira/issues", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/jira/issues")>()),
  checkProject: vi.fn(),
  isJiraAdmin: vi.fn(),
  listProjects: vi.fn(),
  storyIssueType: vi.fn(),
}));
vi.mock("../src/page/sample-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/sample-page")>()),
  createPage: vi.fn(),
  listSpaces: vi.fn(),
  rebarMacro: vi.fn(),
}));
vi.mock("../src/store/jira", () => ({
  lastStoryProject: vi.fn(),
  saveTarget: vi.fn(),
  saveTargetIssueType: vi.fn(),
}));
vi.mock("../src/store/settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/store/settings")>()),
  loadSettings: vi.fn(),
  saveSettings: vi.fn(),
}));

const context = { accountId: "acct-1" };
const NOW = new Date("2026-12-05T12:00:00Z");
const valid = {
  projectKey: " sec ",
  issueType: " Task ",
  minSeverity: "High",
  showDismissed: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(loadSettings).mockResolvedValue(DEFAULT_SETTINGS);
  vi.mocked(isJiraAdmin).mockResolvedValue(true);
  vi.mocked(storyIssueType).mockResolvedValue("10004");
  vi.mocked(listProjects).mockResolvedValue([]);
  vi.mocked(rebarMacro).mockReturnValue(null);
  vi.mocked(lastStoryProject).mockResolvedValue(null);
  vi.mocked(createPage).mockResolvedValue({
    id: "9001",
    url: "https://example.net/wiki/spaces/SBX/pages/9001",
  });
});

describe("parseSettings", () => {
  it("trims and upper-cases what people type", () => {
    expect(parseSettings(valid)).toEqual({
      projectKey: "SEC",
      issueType: "Task",
      minSeverity: "High",
      showDismissed: true,
    });
  });

  it("takes empty fields as none", () => {
    expect(
      parseSettings({ ...valid, projectKey: "", issueType: "  " }),
    ).toMatchObject({ projectKey: null, issueType: null });
  });

  it.each([
    [{ ...valid, projectKey: "not a key" }],
    [{ ...valid, projectKey: 7 }],
    [{ ...valid, issueType: "x".repeat(256) }],
    [{ ...valid, minSeverity: "Severe" }],
    [null],
  ])("refuses %j with a message", (payload) => {
    expect(typeof parseSettings(payload)).toBe("string");
  });
});

describe("the settings API", () => {
  it("doesn't ask Jira unless the settings page asks", async () => {
    await expect(loadSettingsFor({ askAdmin: false })).resolves.toEqual({
      ok: true,
      settings: DEFAULT_SETTINGS,
      canChange: false,
    });
    expect(isJiraAdmin).not.toHaveBeenCalled();
  });

  it("says whether a settings page user may change them", async () => {
    vi.mocked(isJiraAdmin).mockResolvedValue(false);
    await expect(loadSettingsFor({ askAdmin: true })).resolves.toMatchObject({
      ok: true,
      canChange: false,
    });
  });

  it("saves for a Jira admin, after checking the project", async () => {
    const response = await saveSettingsFor(context, valid, NOW);
    expect(checkProject).toHaveBeenCalledWith("SEC");
    expect(saveSettings).toHaveBeenCalledWith(
      expect.objectContaining({ projectKey: "SEC", minSeverity: "High" }),
      "acct-1",
      NOW,
    );
    expect(response).toMatchObject({ ok: true, canChange: true });
  });

  it("refuses anyone who isn't a Jira admin", async () => {
    vi.mocked(isJiraAdmin).mockResolvedValue(false);
    await expect(saveSettingsFor(context, valid, NOW)).resolves.toEqual({
      ok: false,
      message: ADMIN_ONLY,
    });
    expect(saveSettings).not.toHaveBeenCalled();
  });

  it("refuses a call with no user", async () => {
    await expect(saveSettingsFor({}, valid, NOW)).resolves.toEqual({
      ok: false,
      message: ADMIN_ONLY,
    });
    expect(isJiraAdmin).not.toHaveBeenCalled();
  });

  it("shows Jira's plain refusal of the project", async () => {
    vi.mocked(checkProject).mockRejectedValue(
      new JiraError("Jira has no project SEC that you can see."),
    );
    await expect(saveSettingsFor(context, valid, NOW)).resolves.toEqual({
      ok: false,
      message: "Jira has no project SEC that you can see.",
    });
    expect(saveSettings).not.toHaveBeenCalled();
  });
});

describe("the welcome", () => {
  const request = { spaceId: "65538", sampleId: "refunds", projectKey: "sbx" };
  const macro = { type: "extension", attrs: { extensionKey: "app/env" } };

  it("lists the spaces, projects, samples and settings to start from", async () => {
    const spaces = [{ id: "65538", key: "ENG", name: "Engineering" }];
    const projects = [{ key: "SBX", name: "Sandbox" }];
    vi.mocked(listSpaces).mockResolvedValue(spaces);
    vi.mocked(listProjects).mockResolvedValue(projects);
    vi.mocked(lastStoryProject).mockResolvedValue("SBX");
    const response = await loadWelcome(context);
    expect(response).toMatchObject({
      ok: true,
      spaces,
      projects,
      projectTrouble: null,
      settings: DEFAULT_SETTINGS,
      recentProjectKey: "SBX",
    });
    expect(response.ok && response.samples.map(({ id }) => id)).toEqual(
      SAMPLES.map(({ id }) => id),
    );
    expect(response.ok && response.samples[0]).toEqual({
      id: "refunds",
      title: SAMPLE_TITLE,
      summary: expect.any(String) as string,
      tag: "Start here",
      expected: { critical: 0, high: 6, medium: 4, low: 1 },
      top: SAMPLES[0]?.top,
    });
    expect(response.ok && response.samples[0]?.top).toHaveLength(3);
  });

  it("still loads when the last story project can't be read", async () => {
    vi.mocked(listSpaces).mockResolvedValue([]);
    vi.mocked(lastStoryProject).mockRejectedValue(new Error("SQL down"));
    await expect(loadWelcome(context)).resolves.toMatchObject({
      ok: true,
      recentProjectKey: null,
    });
  });

  it("says why Jira's projects couldn't be listed, and still loads", async () => {
    vi.mocked(listSpaces).mockResolvedValue([
      { id: "65538", key: "ENG", name: "Engineering" },
    ]);
    vi.mocked(listProjects).mockRejectedValue(
      new JiraError("Rebar couldn't reach Jira to list your projects."),
    );
    await expect(loadWelcome(context)).resolves.toMatchObject({
      ok: true,
      projects: [],
      projectTrouble: "Rebar couldn't reach Jira to list your projects.",
    });
  });

  it("leaves Forge's sign-in error to Forge", async () => {
    const needsAuth = Object.assign(new Error("Authentication Required"), {
      name: "NEEDS_AUTHENTICATION_ERR",
    });
    vi.mocked(listSpaces).mockResolvedValue([]);
    vi.mocked(listProjects).mockRejectedValue(needsAuth);
    await expect(loadWelcome(context)).rejects.toBe(needsAuth);
  });

  it("shows Confluence's refusal as a sentence", async () => {
    vi.mocked(listSpaces).mockRejectedValue(new ConfluenceError("Try again."));
    await expect(loadWelcome(context)).resolves.toEqual({
      ok: false,
      message: "Try again.",
    });
  });

  it("creates the sample page and sends its stories to the project", async () => {
    const response = await createSamplePage(context, request, NOW);
    expect(checkProject).toHaveBeenCalledWith("SBX");
    expect(storyIssueType).toHaveBeenCalledWith("SBX");
    expect(createPage).toHaveBeenCalledWith(
      "65538",
      SAMPLE_TITLE,
      expect.objectContaining({ type: "doc" }),
    );
    expect(saveTarget).toHaveBeenCalledWith(
      "9001",
      { projectKey: "SBX", epicKey: null },
      "acct-1",
      NOW,
    );
    expect(saveTargetIssueType).not.toHaveBeenCalled();
    expect(response).toEqual({
      ok: true,
      pageUrl: "https://example.net/wiki/spaces/SBX/pages/9001",
      macro: false,
      drafted: false,
    });
  });

  it("creates the sample page with no Jira project", async () => {
    const response = await createSamplePage(
      context,
      { ...request, projectKey: "" },
      NOW,
    );
    expect(checkProject).not.toHaveBeenCalled();
    expect(storyIssueType).not.toHaveBeenCalled();
    expect(saveTarget).not.toHaveBeenCalled();
    expect(createPage).toHaveBeenCalledWith(
      "65538",
      SAMPLE_TITLE,
      expect.objectContaining({ type: "doc" }),
    );
    expect(response).toMatchObject({ ok: true });
  });

  it("starts the new page's draft once the page is made", async () => {
    const start = vi.fn().mockResolvedValue(true);
    const response = await createSamplePage(context, request, NOW, start);
    expect(start).toHaveBeenCalledWith("9001", "acct-1", NOW);
    expect(response).toMatchObject({ ok: true, drafted: true });
  });

  it("starts the draft of a pasted page too", async () => {
    const start = vi.fn().mockResolvedValue(true);
    const response = await createPastedPage(
      context,
      { ...request, title: "My design", text: "The API stores requests." },
      NOW,
      start,
    );
    expect(start).toHaveBeenCalledWith("9001", "acct-1", NOW);
    expect(response).toMatchObject({ ok: true, drafted: true });
  });

  it("says the AI pass was skipped when only the rule pack drafted", async () => {
    const start = vi.fn().mockResolvedValue("rules");
    const response = await createSamplePage(context, request, NOW, start);
    expect(response).toMatchObject({
      ok: true,
      drafted: true,
      aiSkipped: true,
    });
  });

  it("leaves the AI pass unskipped when it was queued", async () => {
    const start = vi.fn().mockResolvedValue(true);
    const response = await createSamplePage(context, request, NOW, start);
    expect(response).not.toHaveProperty("aiSkipped");
  });

  it("starts no draft when the page isn't made", async () => {
    const start = vi.fn().mockResolvedValue(true);
    vi.mocked(createPage).mockRejectedValue(new ConfluenceError("No room."));
    await createSamplePage(context, request, NOW, start);
    expect(start).not.toHaveBeenCalled();
  });

  it("creates the sample that was picked", async () => {
    await createSamplePage(context, { ...request, sampleId: "rebar" }, NOW);
    const rebar = SAMPLES.find(({ id }) => id === "rebar");
    expect(createPage).toHaveBeenCalledWith("65538", rebar?.title, rebar?.doc);
  });

  it("puts the Rebar macro at the top, with the plain page as a fallback", async () => {
    vi.mocked(rebarMacro).mockReturnValue(macro);
    const response = await createSamplePage(context, request, NOW);
    const refunds = SAMPLES[0]?.doc;
    expect(createPage).toHaveBeenCalledWith(
      "65538",
      SAMPLE_TITLE,
      { ...refunds, content: [macro, ...(refunds?.content ?? [])] },
      refunds,
    );
    expect(response).toMatchObject({ ok: true, macro: true });
  });

  it("says the macro isn't there when Confluence took the fallback", async () => {
    vi.mocked(rebarMacro).mockReturnValue(macro);
    vi.mocked(createPage).mockResolvedValue({
      id: "9001",
      url: "https://example.net/wiki/spaces/SBX/pages/9001",
      fellBack: true,
    });
    await expect(
      createSamplePage(context, request, NOW),
    ).resolves.toMatchObject({ ok: true, macro: false });
  });

  it("checks the project before it creates a page", async () => {
    vi.mocked(checkProject).mockRejectedValue(
      new JiraError("Jira has no project SBX that you can see."),
    );
    await expect(createSamplePage(context, request, NOW)).resolves.toEqual({
      ok: false,
      message: "Jira has no project SBX that you can see.",
    });
    expect(createPage).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...request, spaceId: "../1" }],
    [{ ...request, projectKey: "not a key" }],
    [{ ...request, projectKey: 5 }],
    [{ ...request, sampleId: "nope" }],
    [{ spaceId: "65538", projectKey: "" }],
    [null],
  ])("refuses %j with a message", async (payload) => {
    const response = await createSamplePage(context, payload, NOW);
    expect(response.ok).toBe(false);
    expect(createPage).not.toHaveBeenCalled();
  });

  it("needs a signed-in user", async () => {
    await expect(createSamplePage({}, request, NOW)).resolves.toMatchObject({
      ok: false,
    });
    await expect(loadWelcome({})).resolves.toMatchObject({ ok: false });
  });
});

describe("the pasted design", () => {
  const request = {
    spaceId: "65538",
    projectKey: "",
    title: " My design ",
    text: "First line.\nSame paragraph.\n\n\nSecond paragraph.",
  };

  it("makes a page with one paragraph per blank-line block", async () => {
    const response = await createPastedPage(context, request, NOW);
    expect(createPage).toHaveBeenCalledWith("65538", "My design", {
      type: "doc",
      version: 1,
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "First line." },
            { type: "hardBreak" },
            { type: "text", text: "Same paragraph." },
          ],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Second paragraph." }],
        },
      ],
    });
    expect(saveTarget).not.toHaveBeenCalled();
    expect(response).toMatchObject({ ok: true });
  });

  it("sends its stories to a chosen project", async () => {
    await createPastedPage(context, { ...request, projectKey: "SBX" }, NOW);
    expect(checkProject).toHaveBeenCalledWith("SBX");
    expect(saveTarget).toHaveBeenCalledWith(
      "9001",
      { projectKey: "SBX", epicKey: null },
      "acct-1",
      NOW,
    );
  });

  it.each([
    [
      { ...request, text: "  \n\n \t " },
      "Paste the text of your design first.",
    ],
    [{ ...request, text: 7 }, "Paste the text of your design first."],
    [{ ...request, title: "  " }, "Give the page a title."],
    [
      { ...request, text: "x".repeat(MAX_PASTE + 1) },
      "That's more than 20,000 characters. Paste a shorter part of the design.",
    ],
  ])("refuses %j with a plain message", async (payload, message) => {
    await expect(createPastedPage(context, payload, NOW)).resolves.toEqual({
      ok: false,
      message,
    });
    expect(createPage).not.toHaveBeenCalled();
  });
});
