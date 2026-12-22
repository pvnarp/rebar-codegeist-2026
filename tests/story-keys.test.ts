import { beforeEach, describe, expect, it, vi } from "vitest";
import { HIDDEN_STORY, stateOf } from "../src/api/macro-context";
import { listThreatsAction } from "../src/api/rovo";
import type { ReviewedThreat, SavedDraft, Story } from "../src/api/types";
import { canBrowseProject } from "../src/jira/issues";
import { readAccess } from "../src/page/read-page";
import { loadDraft } from "../src/store/drafts";
import { loadSystemModel } from "../src/store/system-model";

vi.mock("../src/jira/issues", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/jira/issues")>()),
  canBrowseProject: vi.fn(),
}));
vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/read-page")>()),
  readAccess: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(() => Promise.resolve([])),
}));
vi.mock("../src/store/jira", () => ({ loadTarget: vi.fn() }));
vi.mock("../src/store/ai-jobs", () => ({ loadAiPass: vi.fn() }));
vi.mock("../src/store/system-model", () => ({
  loadSystemModel: vi.fn(() => Promise.resolve(null)),
}));
vi.mock("../src/store/drift", () => ({ loadDrift: vi.fn() }));
vi.mock("../src/api/draft-threats", () => ({ draftThreats: vi.fn() }));

const story = (key: string): Story => ({
  id: `100${key.slice(-1)}`,
  key,
  status: "indeterminate",
  statusName: "In Review",
});

const threat = (id: string, own: Story | null): ReviewedThreat => ({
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
  review: {
    status: "accepted",
    dismissReason: null,
    reviewedBy: "acct-2",
    reviewedAt: null,
  },
  current: true,
  story: own,
});

const saved: SavedDraft = {
  pageTitle: "Design",
  pageVersion: 2,
  notes: [],
  threats: [
    threat("a", story("SBX-1")),
    threat("b", story("SBX-2")),
    threat("c", null),
  ],
};

const call = {
  type: "page" as const,
  id: "524289",
  accountId: "acct-1",
  access: { canEdit: false },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadSystemModel).mockResolvedValue(null);
  vi.mocked(loadDraft).mockResolvedValue(saved);
  vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
});

describe("story keys for a page reader", () => {
  it("leaves out the key and status name when the reader can't browse the project", async () => {
    vi.mocked(canBrowseProject).mockResolvedValue(false);
    const response = await stateOf(call);
    const stories = response.ok
      ? response.state.draft?.threats.map(({ story: own }) => own)
      : [];
    expect(stories).toEqual([
      {
        id: "1001",
        key: HIDDEN_STORY,
        status: "indeterminate",
        statusName: null,
      },
      {
        id: "1002",
        key: HIDDEN_STORY,
        status: "indeterminate",
        statusName: null,
      },
      null,
    ]);
    expect(JSON.stringify(response)).not.toMatch(/SBX-|In Review/);
    expect(canBrowseProject).toHaveBeenCalledTimes(1);
    expect(canBrowseProject).toHaveBeenCalledWith("SBX");
  });

  it("shows the key and status name when the reader can browse it", async () => {
    vi.mocked(canBrowseProject).mockResolvedValue(true);
    const response = await stateOf(call);
    expect(response.ok && response.state.draft?.threats[0]?.story).toEqual(
      story("SBX-1"),
    );
  });

  it("says in Jira in the Rovo list when the reader can't browse the project", async () => {
    vi.mocked(canBrowseProject).mockResolvedValue(false);
    const result = await listThreatsAction(
      { context: { confluence: { contentId: "524289" } } },
      { principal: { accountId: "acct-1" } },
    );
    expect(JSON.stringify(result)).not.toMatch(/SBX-|In Review/);
    const threats = (result as { threats: { story: string | null }[] }).threats;
    expect(threats.map(({ story: own }) => own)).toEqual([
      HIDDEN_STORY,
      HIDDEN_STORY,
      null,
    ]);
  });
});
