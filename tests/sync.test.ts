import { beforeEach, describe, expect, it, vi } from "vitest";
import { BADGE_ICON, bylineProperties, bylineTitle } from "../src/api/byline";
import { parseStatus, readStatuses } from "../src/jira/issues";
import {
  countOpen,
  countPage,
  forgetStory,
  saveStoryStatus,
  unfinishedStories,
} from "../src/store/jira";
import { announce } from "../src/live/page-channel";
import { changedSinceReview } from "../src/store/drift";
import { findStory } from "../src/store/story-source";
import { CATCH_UP_BATCH, catchUp, onIssueEvent } from "../src/sync/stories";

vi.mock("../src/store/jira", () => ({
  countOpen: vi.fn(),
  countPage: vi.fn(),
  forgetStory: vi.fn(),
  saveStoryStatus: vi.fn(),
  unfinishedStories: vi.fn(),
}));
vi.mock("../src/store/story-source", () => ({ findStory: vi.fn() }));
vi.mock("../src/live/page-channel", () => ({ announce: vi.fn() }));
vi.mock("../src/store/drift", () => ({ changedSinceReview: vi.fn() }));
vi.mock("../src/jira/issues", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/jira/issues")>()),
  readStatuses: vi.fn(),
}));

const NOW = new Date("2026-11-11T12:00:00Z");
const status = (key: string, name = "In Review"): object => ({
  name,
  statusCategory: { key },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.mocked(findStory).mockResolvedValue({ pageId: "524289", threatId: "t-1" });
  vi.mocked(changedSinceReview).mockResolvedValue(false);
  vi.mocked(countPage).mockResolvedValue({ threats: 12, stories: 2 });
});

describe("parseStatus", () => {
  it.each(["new", "indeterminate", "done"])("reads category %s", (key) => {
    expect(parseStatus(status(key))).toEqual({
      category: key,
      name: "In Review",
    });
  });

  it.each([null, {}, { statusCategory: { key: "undefined" } }, "Done"])(
    "refuses %j",
    (value) => {
      expect(parseStatus(value)).toBeNull();
    },
  );

  it("keeps a missing name as null", () => {
    expect(parseStatus({ statusCategory: { key: "done" } })).toEqual({
      category: "done",
      name: null,
    });
  });
});

describe("onIssueEvent", () => {
  it("saves the status of an updated issue", async () => {
    await onIssueEvent(
      {
        eventType: "avi:jira:updated:issue",
        issue: { id: "10001", fields: { status: status("done", "Done") } },
      },
      () => NOW,
    );
    expect(saveStoryStatus).toHaveBeenCalledWith("10001", "done", "Done", NOW);
  });

  it("forgets the story of a deleted issue", async () => {
    vi.mocked(forgetStory).mockResolvedValue(true);
    await onIssueEvent({
      eventType: "avi:jira:deleted:issue",
      issue: { id: "10001", fields: {} },
    });
    expect(forgetStory).toHaveBeenCalledWith("10001");
    expect(saveStoryStatus).not.toHaveBeenCalled();
  });

  it.each([
    null,
    {},
    { issue: { id: "10001 OR 1=1" } },
    { issue: { id: 10001, fields: { status: status("done") } } },
  ])("ignores an event it can't trust: %j", async (event) => {
    await onIssueEvent(event);
    expect(saveStoryStatus).not.toHaveBeenCalled();
    expect(forgetStory).not.toHaveBeenCalled();
  });

  it("ignores an update without a status it knows", async () => {
    await onIssueEvent({
      eventType: "avi:jira:updated:issue",
      issue: { id: "10001", fields: { summary: "x" } },
    });
    expect(saveStoryStatus).not.toHaveBeenCalled();
  });
});

describe("onIssueEvent live update", () => {
  it("tells the story's page its new status, with ids only", async () => {
    vi.mocked(saveStoryStatus).mockResolvedValue(true);
    await onIssueEvent({
      eventType: "avi:jira:updated:issue",
      issue: {
        id: "10001",
        fields: { status: status("done", "Done"), summary: "Secret plan" },
      },
    });
    expect(findStory).toHaveBeenCalledWith("10001");
    expect(announce).toHaveBeenCalledWith("524289", {
      kind: "story",
      issueId: "10001",
      status: "done",
    });
  });

  it("tells the page when its story is deleted", async () => {
    vi.mocked(forgetStory).mockResolvedValue(true);
    await onIssueEvent({
      eventType: "avi:jira:deleted:issue",
      issue: { id: "10001", fields: {} },
    });
    expect(announce).toHaveBeenCalledWith("524289", {
      kind: "story",
      issueId: "10001",
      status: "deleted",
    });
  });

  it("stays quiet for an issue that isn't a Rebar story", async () => {
    vi.mocked(findStory).mockResolvedValue(null);
    await onIssueEvent({
      eventType: "avi:jira:updated:issue",
      issue: { id: "555", fields: { status: status("done", "Done") } },
    });
    await onIssueEvent({
      eventType: "avi:jira:deleted:issue",
      issue: { id: "555", fields: {} },
    });
    expect(saveStoryStatus).not.toHaveBeenCalled();
    expect(forgetStory).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
  });

  it("stays quiet when the status wasn't saved", async () => {
    vi.mocked(saveStoryStatus).mockResolvedValue(false);
    await onIssueEvent({
      eventType: "avi:jira:updated:issue",
      issue: { id: "10001", fields: { status: status("done", "Done") } },
    });
    expect(announce).not.toHaveBeenCalled();
  });
});

describe("catchUp", () => {
  it("re-reads unfinished stories and saves what Jira returns", async () => {
    vi.mocked(unfinishedStories).mockResolvedValue(["10001", "10002"]);
    vi.mocked(readStatuses).mockResolvedValue(
      new Map([["10001", { category: "done" as const, name: "Done" }]]),
    );
    await expect(catchUp(() => NOW)).resolves.toBe(1);
    expect(unfinishedStories).toHaveBeenCalledWith(CATCH_UP_BATCH);
    expect(readStatuses).toHaveBeenCalledWith(["10001", "10002"]);
    expect(saveStoryStatus).toHaveBeenCalledTimes(1);
    expect(forgetStory).not.toHaveBeenCalled();
  });

  it("does nothing when every story is done", async () => {
    vi.mocked(unfinishedStories).mockResolvedValue([]);
    await expect(catchUp()).resolves.toBe(0);
    expect(readStatuses).not.toHaveBeenCalled();
  });
});

describe("bylineTitle", () => {
  it.each([
    [0, 0, "Threat model"],
    [1, 0, "1 threat"],
    [1, 1, "1 threat, 1 story"],
    [2, 1, "2 threats, 1 story"],
    [12, 0, "12 threats"],
    [12, 2, "12 threats, 2 stories"],
    [140, 37, "140 threats, 37 stories"],
  ])("reads %i threats and %i stories as %j", (threats, stories, title) => {
    expect(bylineTitle({ threats, stories })).toBe(title);
  });
});

describe("bylineProperties", () => {
  const payload = { extension: { content: { id: "524289", type: "page" } } };

  it("says the counts are unavailable when the store fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(countOpen).mockRejectedValue(new Error("Unknown column"));
    await expect(bylineProperties(payload)).resolves.toEqual({
      title: "Threat model",
      tooltip:
        "Rebar couldn't read this page's threats just now. Reload in a minute.",
      icon: BADGE_ICON.grey,
    });
  });

  it("shows how many accepted threats are open", async () => {
    vi.mocked(countOpen).mockResolvedValue({
      accepted: 8,
      open: 3,
      openHigh: 0,
    });
    await expect(bylineProperties(payload)).resolves.toMatchObject({
      title: "12 threats, 2 stories",
    });
    expect(countOpen).toHaveBeenCalledWith("524289");
  });

  it("says when every accepted threat is done", async () => {
    vi.mocked(countOpen).mockResolvedValue({
      accepted: 4,
      open: 0,
      openHigh: 0,
    });
    await expect(bylineProperties(payload)).resolves.toMatchObject({
      title: "12 threats, 2 stories",
    });
  });

  it("reads well for a single threat", async () => {
    vi.mocked(countPage).mockResolvedValue({ threats: 1, stories: 1 });
    vi.mocked(countOpen).mockResolvedValue({
      accepted: 1,
      open: 1,
      openHigh: 0,
    });
    await expect(bylineProperties(payload)).resolves.toMatchObject({
      title: "1 threat, 1 story",
    });
  });

  it("is red while a high or critical threat is open", async () => {
    vi.mocked(countOpen).mockResolvedValue({
      accepted: 8,
      open: 3,
      openHigh: 1,
    });
    await expect(bylineProperties(payload)).resolves.toMatchObject({
      title: "12 threats, 2 stories",
      icon: BADGE_ICON.red,
    });
  });

  it("is amber when only lower threats are open", async () => {
    vi.mocked(countOpen).mockResolvedValue({
      accepted: 8,
      open: 3,
      openHigh: 0,
    });
    await expect(bylineProperties(payload)).resolves.toMatchObject({
      icon: BADGE_ICON.amber,
    });
  });

  it("is green when every accepted threat is done", async () => {
    vi.mocked(countOpen).mockResolvedValue({
      accepted: 4,
      open: 0,
      openHigh: 0,
    });
    await expect(bylineProperties(payload)).resolves.toMatchObject({
      icon: BADGE_ICON.green,
    });
  });

  it("is grey with the counts when the page changed since review", async () => {
    vi.mocked(countOpen).mockResolvedValue({
      accepted: 8,
      open: 3,
      openHigh: 2,
    });
    vi.mocked(changedSinceReview).mockResolvedValue(true);
    await expect(bylineProperties(payload)).resolves.toMatchObject({
      title: "12 threats, 2 stories",
      icon: BADGE_ICON.grey,
    });
    expect(changedSinceReview).toHaveBeenCalledWith("524289");
  });

  it("stays plain without accepted threats, even after an edit", async () => {
    vi.mocked(changedSinceReview).mockResolvedValue(true);
    vi.mocked(countPage).mockResolvedValue({ threats: 12, stories: 0 });
    vi.mocked(countOpen).mockResolvedValue({
      accepted: 0,
      open: 0,
      openHigh: 0,
    });
    await expect(bylineProperties(payload)).resolves.toEqual({
      title: "12 threats",
      tooltip: expect.any(String) as string,
    });
  });

  it("stays plain without accepted threats", async () => {
    vi.mocked(countPage).mockResolvedValue({ threats: 0, stories: 0 });
    vi.mocked(countOpen).mockResolvedValue({
      accepted: 0,
      open: 0,
      openHigh: 0,
    });
    await expect(bylineProperties(payload)).resolves.toMatchObject({
      title: "Threat model",
    });
  });

  it("counts every threat on the page, not only accepted ones", async () => {
    // The live page: 12 threats, 2 accepted, each with a story.
    vi.mocked(countPage).mockResolvedValue({ threats: 12, stories: 2 });
    vi.mocked(countOpen).mockResolvedValue({
      accepted: 2,
      open: 2,
      openHigh: 0,
    });
    await expect(bylineProperties(payload)).resolves.toMatchObject({
      title: "12 threats, 2 stories",
    });
    expect(countPage).toHaveBeenCalledWith("524289");
  });

  it.each([null, {}, { extension: { content: { id: "../x" } } }])(
    "reads nothing for a payload it can't trust: %j",
    async (bad) => {
      await expect(bylineProperties(bad)).resolves.toMatchObject({
        title: "Threat model",
      });
      expect(countOpen).not.toHaveBeenCalled();
    },
  );
});
