import { beforeEach, describe, expect, it, vi } from "vitest";
import { createStories } from "../src/api/create-stories";
import type { ReviewedThreat, Severity } from "../src/api/types";
import {
  PRIORITY_NAMES,
  createIssue,
  storyPriorities,
} from "../src/jira/issues";
import { readAccess, readLocation } from "../src/page/read-page";
import { loadDraft } from "../src/store/drafts";
import { claimStory, loadTarget } from "../src/store/jira";
import { DEFAULT_SETTINGS, loadSettings } from "../src/store/settings";

const requestJira = vi.hoisted(() => vi.fn());

vi.mock("@forge/api", (): object => ({
  asUser: (): object => ({ requestJira }),
  asApp: (): object => ({ requestJira }),
  route: (parts: TemplateStringsArray, ...values: unknown[]): string =>
    parts.reduce((path, part, i) => path + String(values[i - 1]) + part),
}));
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

const reply = (status: number, body: unknown): object => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
});

/** A site's priority scheme, with names Rebar must not pick by mistake. */
const SCHEME = [
  { id: "1", name: "Highest" },
  { id: "2", name: "High" },
  { id: "3", name: "Medium" },
  { id: "4", name: "Low" },
  { id: "5", name: "Lowest" },
  { id: "6", name: "Critical" },
];

const createFields = (allowedValues: unknown[] | null): object => ({
  fields: [
    { fieldId: "summary", allowedValues: undefined },
    ...(allowedValues === null ? [] : [{ fieldId: "priority", allowedValues }]),
  ],
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("Jira priority by Rebar severity", () => {
  it("maps each severity to one priority name", () => {
    expect(PRIORITY_NAMES).toEqual({
      Critical: "Highest",
      High: "High",
      Medium: "Medium",
      Low: "Low",
    });
  });

  it("picks each id by exact name from the story type's create screen", async () => {
    requestJira.mockResolvedValue(reply(200, createFields(SCHEME)));
    await expect(storyPriorities("RD", "10004")).resolves.toEqual({
      Critical: "1",
      High: "2",
      Medium: "3",
      Low: "4",
    });
    expect(requestJira).toHaveBeenCalledWith(
      "/rest/api/3/issue/createmeta/RD/issuetypes/10004?maxResults=200",
      expect.anything(),
    );
  });

  it("reads the fields when Jira pages them as results", async () => {
    requestJira.mockResolvedValue(
      reply(200, {
        results: [{ fieldId: "priority", allowedValues: SCHEME }],
      }),
    );
    await expect(storyPriorities("RD", "10004")).resolves.toMatchObject({
      High: "2",
    });
  });

  it("gives a severity no priority when the site lacks its name, with no other name instead", async () => {
    // No Highest: Critical must not become "Critical", "High" or anything.
    requestJira.mockResolvedValue(
      reply(200, createFields(SCHEME.filter(({ name }) => name !== "Highest"))),
    );
    const ids = await storyPriorities("RD", "10004");
    expect(ids).toEqual({ High: "2", Medium: "3", Low: "4" });
    expect(ids).not.toHaveProperty("Critical");
  });

  it("gives none when priority isn't on the create screen", async () => {
    requestJira.mockResolvedValue(reply(200, createFields(null)));
    await expect(storyPriorities("RD", "10004")).resolves.toEqual({});
  });

  it("gives none when Jira can't be read", async () => {
    requestJira.mockResolvedValue(reply(403, {}));
    await expect(storyPriorities("RD", "10004")).resolves.toEqual({});
    requestJira.mockRejectedValue(new Error("down"));
    await expect(storyPriorities("RD", "10004")).resolves.toEqual({});
  });

  it("sends the priority by id, and no priority field without one", async () => {
    requestJira.mockResolvedValue(reply(201, { id: "10001", key: "RD-1" }));
    const story = {
      projectKey: "RD",
      issueTypeId: "10004",
      epicKey: null,
      summary: "A threat",
      description: { version: 1, type: "doc", content: [] },
    };
    await createIssue({ ...story, priorityId: "2" });
    await createIssue(story);
    const bodies = requestJira.mock.calls.map(
      ([, init]) =>
        JSON.parse((init as RequestInit).body as string) as {
          fields: Record<string, unknown>;
        },
    );
    expect(bodies[0]?.fields.priority).toEqual({ id: "2" });
    expect(bodies[1]?.fields).not.toHaveProperty("priority");
  });
});

describe("Create stories", () => {
  const context = {
    accountId: "acct-1",
    extension: { content: { id: "524289", type: "page" } },
  };

  const threat = (id: string, severity: Severity): ReviewedThreat => ({
    id,
    part: "Refunds API",
    stride: "T",
    title: `Threat ${id}`,
    attackStory: ["Step"],
    likelihood: { level: "medium", why: "Because" },
    impact: { level: "high", why: "Because" },
    severity,
    source: ["s1"],
    mitigation: "Fix it",
    acceptanceCriteria: ["It is fixed"],
    origin: "rule",
    quotes: ["A sentence."],
    review: {
      status: "accepted",
      dismissReason: null,
      reviewedBy: "acct-1",
      reviewedAt: null,
    },
    current: true,
    story: null,
  });

  /** The priority id each new story was sent with, by summary. */
  let sent: Record<string, unknown>;

  beforeEach(() => {
    sent = {};
    let next = 0;
    vi.mocked(readAccess).mockResolvedValue({ canEdit: true });
    vi.mocked(readLocation).mockResolvedValue(null);
    vi.mocked(loadTarget).mockResolvedValue({
      projectKey: "RD",
      epicKey: null,
    });
    vi.mocked(claimStory).mockResolvedValue(true);
    // Every severity makes a story, so all four priorities are sent.
    vi.mocked(loadSettings).mockResolvedValue({
      ...DEFAULT_SETTINGS,
      minSeverity: "Low",
    });
    requestJira.mockImplementation((path: string, init?: RequestInit) => {
      if (path.startsWith("/rest/api/3/issue/createmeta/RD/issuetypes/")) {
        return Promise.resolve(reply(200, createFields(SCHEME)));
      }
      if (path.startsWith("/rest/api/3/issue/createmeta/RD/issuetypes")) {
        return Promise.resolve(
          reply(200, {
            issueTypes: [
              { id: "10004", name: "Story", subtask: false, hierarchyLevel: 0 },
            ],
          }),
        );
      }
      const { fields } = JSON.parse(init?.body as string) as {
        fields: { summary: string; priority?: { id: string } };
      };
      sent[fields.summary] = fields.priority?.id;
      next += 1;
      return Promise.resolve(
        reply(201, { id: `100${String(next)}`, key: `RD-${String(next)}` }),
      );
    });
  });

  it("sends each story with the priority of its severity", async () => {
    vi.mocked(loadDraft).mockResolvedValue({
      pageTitle: "Design",
      pageVersion: 1,
      notes: [],
      threats: [
        threat("c", "Critical"),
        threat("h", "High"),
        threat("m", "Medium"),
        threat("l", "Low"),
      ],
    });
    await createStories(context);
    expect(sent).toEqual({
      "Threat c": "1",
      "Threat h": "2",
      "Threat m": "3",
      "Threat l": "4",
    });
  });

  it("names the new story's key in the notice and returns it to link", async () => {
    vi.mocked(loadDraft).mockResolvedValue({
      pageTitle: "Design",
      pageVersion: 1,
      notes: [],
      threats: [threat("h", "High")],
    });
    await expect(createStories(context)).resolves.toMatchObject({
      ok: true,
      notice: "Created 1 story: RD-1.",
      created: [{ id: "1001", key: "RD-1" }],
    });
  });
});
