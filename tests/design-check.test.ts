import { beforeEach, describe, expect, it, vi } from "vitest";
import rebar from "../samples/rebar.adf.json";
import refunds from "../samples/refunds-service.adf.json";
import { draftFromPage, draftThreats } from "../src/api/draft-threats";
import { draftThreatsAction } from "../src/api/rovo";
import { SAMPLES } from "../src/api/welcome";
import type { AdfNode } from "../src/page/adf-text";
import { looksLikeDesign, NOT_A_DESIGN } from "../src/page/design-check";
import { readAccess, readPage, type PageBody } from "../src/page/read-page";
import { loadDraft, saveDraft } from "../src/store/drafts";
import { queueAiPass } from "../src/draft/ai-job";
import { noRisksText } from "../static/map/src/steps";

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
vi.mock("../src/store/jira", () => ({ loadTarget: vi.fn() }));
vi.mock("../src/store/ai-jobs", () => ({ loadAiPass: vi.fn() }));
vi.mock("../src/draft/ai-job", () => ({ queueAiPass: vi.fn() }));
vi.mock("../src/store/system-model", () => ({ loadSystemModel: vi.fn() }));
vi.mock("../src/store/drift", () => ({ loadDrift: vi.fn() }));

const paragraphs = (...texts: string[]): AdfNode => ({
  type: "doc",
  content: texts.map((text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })),
});

const meetingNotes: PageBody = {
  title: "Weekly sync, Dec 8",
  version: 3,
  doc: paragraphs(
    "Attendees: Ana, Raj and Mei.",
    "Ana shared the Q3 roadmap and the hiring plan.",
    "Raj will follow up with marketing about the launch date.",
    "Action items: Mei to book the offsite and send the agenda by Friday.",
  ),
};
const blank: PageBody = { title: "Untitled", version: 1, doc: paragraphs() };
const refundsPage: PageBody = {
  title: "Refunds service: design",
  version: 1,
  doc: refunds,
};
const rebarPage: PageBody = {
  title: "Rebar's own design",
  version: 1,
  doc: rebar,
};

const check = (page: PageBody): boolean =>
  looksLikeDesign(page.doc, draftFromPage(page).sentences);

describe("looksLikeDesign", () => {
  it("flags a meeting-notes page", () => {
    expect(check(meetingNotes)).toBe(false);
  });

  it("flags a blank page", () => {
    expect(check(blank)).toBe(false);
  });

  it("passes a real design page", () => {
    expect(check(refundsPage)).toBe(true);
  });

  it("passes every sample the welcome offers", () => {
    for (const sample of SAMPLES) {
      expect(
        check({ title: sample.title, version: 1, doc: sample.doc }),
        sample.title,
      ).toBe(true);
    }
  });

  it("needs a system part, not only data or people", () => {
    expect(
      check({
        title: "Notes",
        version: 1,
        doc: paragraphs("The customer asked about their data and account."),
      }),
    ).toBe(false);
  });

  it("leaves a diagram page to the diagram note", () => {
    const doc: AdfNode = {
      type: "doc",
      content: [{ type: "mediaSingle", content: [{ type: "media" }] }],
    };
    expect(check({ title: "Diagram", version: 1, doc })).toBe(true);
  });
});

const context = {
  accountId: "acct-1",
  extension: { content: { id: "524289", type: "page" } },
};
const NOW = new Date("2026-12-09T12:00:00Z");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readAccess).mockResolvedValue({ canEdit: true });
  vi.mocked(loadDraft).mockResolvedValue(null);
});

describe("draftThreats before drafting", () => {
  it.each([
    ["meeting notes", meetingNotes],
    ["a blank page", blank],
  ])(
    "says %s isn't a design yet, saves nothing and asks for no AI pass",
    async (_name, page) => {
      vi.mocked(readPage).mockResolvedValue(page);
      const response = await draftThreats(context, NOW);
      expect(response).toMatchObject({
        ok: true,
        notDesign: true,
        notice: NOT_A_DESIGN,
      });
      expect(saveDraft).not.toHaveBeenCalled();
      expect(queueAiPass).not.toHaveBeenCalled();
    },
  );

  it("drafts anyway when the person asks", async () => {
    vi.mocked(readPage).mockResolvedValue(meetingNotes);
    const response = await draftThreats(context, NOW, { anyway: true });
    expect(response.ok && response.notDesign).toBeFalsy();
    expect(saveDraft).toHaveBeenCalledWith(
      "524289",
      expect.objectContaining({ pageVersion: 3 }),
      "acct-1",
      NOW,
    );
    expect(queueAiPass).toHaveBeenCalled();
  });

  it("drafts a real design page with no note", async () => {
    vi.mocked(readPage).mockResolvedValue(refundsPage);
    const response = await draftThreats(context, NOW);
    expect(response.ok && response.notDesign).toBeFalsy();
    expect(saveDraft).toHaveBeenCalled();
  });

  it("tells the Rovo agent the page isn't a design yet", async () => {
    vi.mocked(readPage).mockResolvedValue(meetingNotes);
    await expect(
      draftThreatsAction({ pageId: "524289" }, { accountId: "acct-1" }),
    ).resolves.toEqual({ message: NOT_A_DESIGN });
  });
});

describe("no risks found on a real design page", () => {
  it("drafts zero rule-pack risks from Rebar's own design", () => {
    expect(check(rebarPage)).toBe(true);
    expect(draftFromPage(rebarPage).threats).toEqual([]);
  });

  it("says what was checked instead of showing an empty list", () => {
    expect(noRisksText(41, 2, null)).toBe(
      "No threats in 41 sentences of version 2, checked by the rule pack. Add detail and Redraft open threats.",
    );
    expect(
      noRisksText(1, 1, { status: "done", threatCount: 0, message: null }),
    ).toBe(
      "No threats in 1 sentence of version 1, checked by the rule pack and the AI pass. Add detail and Redraft open threats.",
    );
  });
});
