import { beforeEach, describe, expect, it, vi } from "vitest";
import refunds from "../samples/refunds-service.adf.json";
import type { ReviewedThreat } from "../src/api/types";
import { redraftPreview } from "../src/api/redraft-preview";
import { readAccess, readPage, type PageBody } from "../src/page/read-page";
import { donePassFor, runsLeftToday } from "../src/store/ai-jobs";
import { confirmText } from "../static/map/src/redraft";

vi.mock("@forge/events", () => ({ Queue: vi.fn() }));
vi.mock("@forge/sql", () => ({
  sql: {},
  migrationRunner: { enqueue: vi.fn(), run: vi.fn() },
}));
vi.mock("@forge/api", () => ({ default: {}, route: vi.fn() }));
vi.mock("@forge/llm", () => ({ chat: vi.fn() }));
vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/read-page")>()),
  readPage: vi.fn(),
  readAccess: vi.fn(),
}));
vi.mock("../src/store/ai-jobs", () => ({
  runsLeftToday: vi.fn(),
  donePassFor: vi.fn(),
}));

const context = {
  accountId: "acct-1",
  extension: { content: { id: "524289", type: "page" } },
};

const meetingNotes: PageBody = {
  title: "Weekly sync, Dec 8",
  version: 3,
  doc: {
    type: "doc",
    content: [
      "Attendees: Ana, Raj and Mei.",
      "Raj will follow up with marketing about the launch date.",
    ].map((text) => ({
      type: "paragraph",
      content: [{ type: "text", text }],
    })),
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readAccess).mockResolvedValue({ canEdit: true });
  vi.mocked(runsLeftToday).mockResolvedValue({ runsLeft: 4, waitMs: 0 });
  vi.mocked(donePassFor).mockResolvedValue(null);
});

describe("redraftPreview on a page that fails the design check", () => {
  it("says no AI run is taken, as Draft stops at the check", async () => {
    vi.mocked(readPage).mockResolvedValue(meetingNotes);
    expect(await redraftPreview(context)).toEqual({
      ok: true,
      preview: { ai: "not-design", runsLeft: 4 },
    });
  });

  it("still takes a run on a design page", async () => {
    vi.mocked(readPage).mockResolvedValue({
      title: "Refunds service: design",
      version: 1,
      doc: refunds,
    });
    expect(await redraftPreview(context)).toEqual({
      ok: true,
      preview: { ai: "runs", runsLeft: 4 },
    });
  });
});

describe("the confirm on a page that fails the design check", () => {
  const review = (
    status: ReviewedThreat["review"]["status"],
  ): ReviewedThreat["review"] => ({
    status,
    dismissReason: null,
    reviewedBy: null,
    reviewedAt: null,
  });

  it("says no AI run is used and every threat stays", () => {
    const threats = [
      { review: review("accepted"), origin: "rule" as const, story: null },
      { review: review("draft"), origin: "ai" as const, story: null },
    ];
    expect(confirmText(threats, true, { ai: "not-design", runsLeft: 4 })).toBe(
      'This page doesn\'t look like a design yet, so "Check the page" uses no AI run and leaves every threat as it is. It then offers Draft anyway.',
    );
  });
});
