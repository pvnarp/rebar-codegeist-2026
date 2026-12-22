import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  JiraError,
  StoryRefused,
  canBrowseProject,
  checkProject,
  createIssue,
  MAX_PROJECT_PAGES,
  isJiraAdmin,
  listProjects,
  readStatuses,
  storyIssueType,
} from "../src/jira/issues";

const requestJira = vi.hoisted(() => vi.fn());

vi.mock("@forge/api", (): object => ({
  asUser: (): object => ({ requestJira }),
  asApp: (): object => ({ requestJira }),
  route: (parts: TemplateStringsArray, ...values: unknown[]): string =>
    parts.reduce((path, part, i) => path + String(values[i - 1]) + part),
}));

const reply = (status: number, body: unknown): object => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("checkProject", () => {
  it("reads the project as the user", async () => {
    requestJira.mockResolvedValue(reply(200, { key: "SBX" }));
    await checkProject("SBX");
    expect(requestJira).toHaveBeenCalledWith(
      "/rest/api/3/project/SBX",
      expect.anything(),
    );
  });

  it.each([403, 404])(
    "says the project can't be found on %i",
    async (status) => {
      requestJira.mockResolvedValue(reply(status, {}));
      await expect(checkProject("NOPE")).rejects.toThrow(
        "Jira has no project NOPE that you can see",
      );
    },
  );
});

describe("storyIssueType", () => {
  const types = [
    { id: "1", name: "Epic", subtask: false, hierarchyLevel: 1 },
    { id: "2", name: "Sub-task", subtask: true, hierarchyLevel: -1 },
    { id: "3", name: "Bug", subtask: false, hierarchyLevel: 0 },
    { id: "4", name: "Task", subtask: false, hierarchyLevel: 0 },
    { id: "5", name: "Story", subtask: false, hierarchyLevel: 0 },
  ];

  it("prefers Story", async () => {
    requestJira.mockResolvedValue(reply(200, { issueTypes: types }));
    await expect(storyIssueType("SBX")).resolves.toBe("5");
  });

  it("falls back to Task", async () => {
    requestJira.mockResolvedValue(
      reply(200, { issueTypes: types.filter(({ id }) => id !== "5") }),
    );
    await expect(storyIssueType("SBX")).resolves.toBe("4");
  });

  it("then to the first standard type, never an epic or sub-task", async () => {
    requestJira.mockResolvedValue(
      reply(200, { values: types.filter(({ id }) => id <= "3") }),
    );
    await expect(storyIssueType("SBX")).resolves.toBe("3");
  });

  it("says when no type will do", async () => {
    requestJira.mockResolvedValue(
      reply(200, { issueTypes: types.slice(0, 2) }),
    );
    await expect(storyIssueType("SBX")).rejects.toThrow(JiraError);
  });

  it("says when the user can't create issues, and who can fix it", async () => {
    requestJira
      .mockResolvedValueOnce(reply(403, {}))
      .mockResolvedValueOnce(
        reply(200, { key: "SBX", lead: { displayName: "Ana Ruiz" } }),
      );
    await expect(storyIssueType("SBX")).rejects.toThrow(
      "You can't create issues in Jira project SBX. Ask the project lead, Ana Ruiz, or a Jira admin to give you the Create issues permission.",
    );
    expect(requestJira).toHaveBeenLastCalledWith(
      "/rest/api/3/project/SBX",
      expect.anything(),
    );
  });

  it("names a Jira admin when Jira gives no project lead", async () => {
    requestJira
      .mockResolvedValueOnce(reply(404, {}))
      .mockResolvedValueOnce(reply(404, {}));
    await expect(storyIssueType("SBX")).rejects.toThrow(
      "You can't create issues in Jira project SBX. Ask a Jira admin to give you the Create issues permission.",
    );
  });
});

describe("createIssue", () => {
  const story = {
    projectKey: "SBX",
    issueTypeId: "5",
    epicKey: null,
    summary: "A threat",
    description: { version: 1, type: "doc", content: [] },
  };

  it("posts the story's fields and returns its id and key", async () => {
    requestJira.mockResolvedValue(reply(201, { id: "10001", key: "SBX-7" }));
    await expect(createIssue(story)).resolves.toEqual({
      id: "10001",
      key: "SBX-7",
    });
    const [path, init] = requestJira.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/rest/api/3/issue");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      fields: {
        project: { key: "SBX" },
        issuetype: { id: "5" },
        summary: "A threat",
        description: story.description,
      },
      properties: [{ key: "rebar", value: {} }],
    });
  });

  it("puts the story under the epic", async () => {
    requestJira.mockResolvedValue(reply(201, { id: "10001", key: "SBX-7" }));
    await createIssue({ ...story, epicKey: "SBX-4" });
    const [, init] = requestJira.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({
      fields: { parent: { key: "SBX-4" } },
    });
  });

  it("passes on Jira's reasons for refusing", async () => {
    requestJira.mockResolvedValue(
      reply(400, {
        errorMessages: [],
        errors: { parent: "Issue 'SBX-4' could not be found" },
      }),
    );
    await expect(createIssue(story)).rejects.toThrow(
      "Jira refused the story: parent: Issue 'SBX-4' could not be found",
    );
  });

  it("marks a refused story, so the others can still be created", async () => {
    requestJira.mockResolvedValue(
      reply(400, { errorMessages: [], errors: { labels: "required" } }),
    );
    await expect(createIssue(story)).rejects.toBeInstanceOf(StoryRefused);
  });

  it("says who can fix a 403, and doesn't mark it as one story's fault", async () => {
    requestJira
      .mockResolvedValueOnce(reply(403, {}))
      .mockResolvedValueOnce(reply(200, { lead: { displayName: "Ana Ruiz" } }));
    const error: unknown = await createIssue(story).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(JiraError);
    expect(error).not.toBeInstanceOf(StoryRefused);
    expect((error as Error).message).toBe(
      "You can't create issues in Jira project SBX. Ask the project lead, Ana Ruiz, or a Jira admin to give you the Create issues permission.",
    );
  });

  it("refuses a reply without an issue key", async () => {
    requestJira.mockResolvedValue(reply(201, {}));
    await expect(createIssue(story)).rejects.toThrow(JiraError);
  });
});

describe("readStatuses", () => {
  it("searches the ids and maps each status", async () => {
    requestJira.mockResolvedValue(
      reply(200, {
        issues: [
          {
            id: "10001",
            fields: {
              status: { name: "Done", statusCategory: { key: "done" } },
            },
          },
          { id: "10002", fields: { status: { name: "Odd" } } },
        ],
      }),
    );
    const statuses = await readStatuses(["10001", "10002", "1; drop"]);
    expect(statuses).toEqual(
      new Map([["10001", { category: "done", name: "Done" }]]),
    );
    const [path, init] = requestJira.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/rest/api/3/search/jql");
    expect(JSON.parse(init.body as string)).toMatchObject({
      jql: "id in (10001, 10002)",
      fields: ["status"],
    });
  });

  it("makes no request for no ids", async () => {
    await expect(readStatuses([])).resolves.toEqual(new Map());
    expect(requestJira).not.toHaveBeenCalled();
  });

  it("throws when Jira refuses, so the next run tries again", async () => {
    requestJira.mockResolvedValue(reply(500, {}));
    await expect(readStatuses(["10001"])).rejects.toThrow(JiraError);
  });
});

describe("storyIssueType with a set story type", () => {
  const types = [
    { id: "4", name: "Task", subtask: false, hierarchyLevel: 0 },
    { id: "5", name: "Story", subtask: false, hierarchyLevel: 0 },
    { id: "1", name: "Epic", subtask: false, hierarchyLevel: 1 },
  ];

  it("uses the set type, whatever its case", async () => {
    requestJira.mockResolvedValue(reply(200, { issueTypes: types }));
    await expect(storyIssueType("SBX", "task")).resolves.toBe("4");
  });

  it("refuses a type the project doesn't have, or an epic", async () => {
    requestJira.mockResolvedValue(reply(200, { issueTypes: types }));
    await expect(storyIssueType("SBX", "Epic")).rejects.toThrow(
      'Jira project SBX has no story type "Epic"',
    );
  });
});

describe("isJiraAdmin", () => {
  it("asks Jira for the Administer Jira permission, as the user", async () => {
    requestJira.mockResolvedValue(
      reply(200, { permissions: { ADMINISTER: { havePermission: true } } }),
    );
    await expect(isJiraAdmin()).resolves.toBe(true);
    expect(requestJira).toHaveBeenCalledWith(
      "/rest/api/3/mypermissions?permissions=ADMINISTER",
      expect.anything(),
    );
  });

  it("is false without the permission", async () => {
    requestJira.mockResolvedValue(
      reply(200, { permissions: { ADMINISTER: { havePermission: false } } }),
    );
    await expect(isJiraAdmin()).resolves.toBe(false);
  });

  it("throws a plain JiraError when Jira can't be asked", async () => {
    requestJira.mockResolvedValue(reply(500, {}));
    await expect(isJiraAdmin()).rejects.toBeInstanceOf(JiraError);
  });
});

describe("listProjects", () => {
  it("lists the projects the user can see, by name", async () => {
    requestJira.mockResolvedValue(
      reply(200, {
        values: [{ key: "SBX", name: "Sandbox" }, { key: "BAD" }],
      }),
    );
    await expect(listProjects()).resolves.toEqual([
      { key: "SBX", name: "Sandbox" },
    ]);
    expect(requestJira).toHaveBeenCalledWith(
      "/rest/api/3/project/search?orderBy=name&startAt=0&maxResults=100",
      expect.anything(),
    );
  });

  it("pages through every project until Jira says it was the last", async () => {
    requestJira
      .mockResolvedValueOnce(
        reply(200, {
          isLast: false,
          values: [
            { key: "A", name: "Alpha" },
            { key: "B", name: "Beta" },
          ],
        }),
      )
      .mockResolvedValueOnce(
        reply(200, { isLast: true, values: [{ key: "C", name: "Gamma" }] }),
      );
    await expect(listProjects()).resolves.toEqual([
      { key: "A", name: "Alpha" },
      { key: "B", name: "Beta" },
      { key: "C", name: "Gamma" },
    ]);
    expect(requestJira).toHaveBeenCalledTimes(2);
    expect(requestJira).toHaveBeenLastCalledWith(
      "/rest/api/3/project/search?orderBy=name&startAt=2&maxResults=100",
      expect.anything(),
    );
  });

  it("keeps the pages it read when a later page fails", async () => {
    requestJira
      .mockResolvedValueOnce(
        reply(200, { isLast: false, values: [{ key: "A", name: "Alpha" }] }),
      )
      .mockResolvedValueOnce(reply(500, {}));
    await expect(listProjects()).resolves.toEqual([
      { key: "A", name: "Alpha" },
    ]);
  });

  it("stops after a bounded number of pages", async () => {
    requestJira.mockImplementation(() =>
      Promise.resolve(
        reply(200, { isLast: false, values: [{ key: "A", name: "Alpha" }] }),
      ),
    );
    await listProjects();
    expect(requestJira).toHaveBeenCalledTimes(MAX_PROJECT_PAGES);
  });

  it("lists none when Jira refuses", async () => {
    requestJira.mockResolvedValue(reply(404, {}));
    await expect(listProjects()).resolves.toEqual([]);
  });

  // Changed on purpose: an empty list here read as "no Jira project yet"
  // on a site that had projects. The failure is now said, not hidden.
  it("says so when Jira can't be reached, instead of listing none", async () => {
    requestJira.mockRejectedValue(new Error("no Jira on this site"));
    await expect(listProjects()).rejects.toThrow(
      "Rebar couldn't reach Jira to list your projects. If Rebar isn't installed in Jira",
    );
  });

  it("gives Forge's reason when the platform refuses the call", async () => {
    requestJira.mockRejectedValue(
      Object.assign(new Error("Forge platform failed"), {
        name: "PROXY_ERR",
        status: 404,
        errorCode: "APP_NOT_INSTALLED",
      }),
    );
    const failure = listProjects();
    await expect(failure).rejects.toBeInstanceOf(JiraError);
    await expect(failure).rejects.toThrow("(Forge said APP_NOT_INSTALLED)");
  });

  it("leaves Forge's sign-in error to Forge, so it can ask for access", async () => {
    const needsAuth = Object.assign(new Error("Authentication Required"), {
      name: "NEEDS_AUTHENTICATION_ERR",
      status: 401,
    });
    requestJira.mockRejectedValue(needsAuth);
    await expect(listProjects()).rejects.toBe(needsAuth);
  });

  it.each([400, 403, 500])(
    "says so when Jira answers %i on the first page",
    async (status) => {
      requestJira.mockResolvedValue(reply(status, { errorMessages: ["no"] }));
      await expect(listProjects()).rejects.toThrow(
        `Jira didn't list your projects (it answered ${String(status)})`,
      );
    },
  );

  it("asks the user to reload when Jira can't sign them in", async () => {
    requestJira.mockResolvedValue(reply(401, {}));
    await expect(listProjects()).rejects.toThrow(
      "Rebar couldn't sign in to Jira as you",
    );
  });

  it("lists a team-managed project like any other", async () => {
    requestJira.mockResolvedValue(
      reply(200, {
        isLast: true,
        values: [
          {
            key: "RD",
            name: "Rebar Demo",
            style: "next-gen",
            simplified: true,
            projectTypeKey: "software",
          },
        ],
      }),
    );
    await expect(listProjects()).resolves.toEqual([
      { key: "RD", name: "Rebar Demo" },
    ]);
  });
});

describe("canBrowseProject", () => {
  it("asks Jira for Browse projects in the project, as the user", async () => {
    requestJira.mockResolvedValue(
      reply(200, {
        permissions: { BROWSE_PROJECTS: { havePermission: true } },
      }),
    );
    await expect(canBrowseProject("SBX")).resolves.toBe(true);
    expect(requestJira).toHaveBeenCalledWith(
      "/rest/api/3/mypermissions?projectKey=SBX&permissions=BROWSE_PROJECTS",
      expect.anything(),
    );
  });

  it("is false without the permission", async () => {
    requestJira.mockResolvedValue(
      reply(200, {
        permissions: { BROWSE_PROJECTS: { havePermission: false } },
      }),
    );
    await expect(canBrowseProject("SBX")).resolves.toBe(false);
  });

  it("is false when Jira refuses or can't be reached", async () => {
    requestJira.mockResolvedValueOnce(reply(404, {}));
    await expect(canBrowseProject("NOPE")).resolves.toBe(false);
    requestJira.mockRejectedValueOnce(new Error("network"));
    await expect(canBrowseProject("SBX")).resolves.toBe(false);
  });
});
