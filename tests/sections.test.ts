import { beforeEach, describe, expect, it, vi } from "vitest";
import refunds from "../samples/refunds-service.adf.json";
import { draftThreats } from "../src/api/draft-threats";
import { EDIT_ONLY } from "../src/api/macro-context";
import {
  listSections,
  modelSection,
  sentenceSections,
} from "../src/api/sections";
import type { SavedDraft } from "../src/api/types";
import { queueAiPass } from "../src/draft/ai-job";
import { textHash } from "../src/draft/text-hash";
import { adfToBlocks, type AdfNode } from "../src/page/adf-text";
import { readAccess, readPage } from "../src/page/read-page";
import { pageSections } from "../src/page/sections";
import { toSentences } from "../src/page/sentences";
import { loadDraft, loadSentences, saveDraft } from "../src/store/drafts";
import { loadSystemModel } from "../src/store/system-model";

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
vi.mock("../src/store/system-model", () => ({ loadSystemModel: vi.fn() }));
vi.mock("../src/store/drift", () => ({ loadDrift: vi.fn() }));
vi.mock("../src/draft/ai-job", () => ({ queueAiPass: vi.fn() }));

const doc = refunds as AdfNode;
const sentences = toSentences(adfToBlocks(doc));
const page = { title: "Refunds service", version: 3, doc };
const saved: SavedDraft = {
  pageTitle: page.title,
  pageVersion: 3,
  threats: [],
  notes: [],
};
const context = {
  accountId: "acct-1",
  extension: { content: { id: "524289", type: "page" } },
};
const NOW = new Date("2026-12-05T12:00:00Z");

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(readAccess).mockResolvedValue({ canEdit: true });
  vi.mocked(readPage).mockResolvedValue(page);
  vi.mocked(loadDraft).mockResolvedValue(saved);
  vi.mocked(loadSentences).mockResolvedValue(sentences);
  vi.mocked(loadSystemModel).mockResolvedValue(null);
  vi.mocked(queueAiPass).mockResolvedValue("queued");
});

describe("pageSections", () => {
  const sections = pageSections(doc);

  it("splits the page at its headings, numbered like the draft", () => {
    expect(sections.map(({ heading }) => heading)).toEqual([
      null,
      "Summary",
      "Goals",
      "Non-goals",
      "Components",
      "How a refund works",
      "Support agents",
      "Data",
      "Rollout",
      "Open questions",
    ]);
    expect(sections.reduce((sum, { sentences: n }) => sum + n, 0)).toBe(
      sentences.length,
    );
    const data = sections.find(({ heading }) => heading === "Data");
    const first = sentences.find(({ sid }) => sid === data?.from);
    expect(first?.text).toMatch(/^The refunds database stores/);
  });

  it("leaves out headings with no text under them", () => {
    expect(
      pageSections({
        type: "doc",
        content: [
          { type: "heading", content: [{ type: "text", text: "Empty" }] },
          { type: "heading", content: [{ type: "text", text: "Full" }] },
          { type: "paragraph", content: [{ type: "text", text: "One. Two." }] },
        ],
      }),
    ).toEqual([{ heading: "Full", from: "s1", to: "s2", sentences: 2 }]);
  });
});

describe("listSections", () => {
  it("lists the headings for an editor", async () => {
    const response = await listSections(context);
    expect(response.ok && response.sections[1]).toEqual({
      index: 1,
      heading: "Summary",
      sentences: pageSections(doc)[1]?.sentences,
    });
  });

  it("is for editors only", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
    await expect(listSections(context)).resolves.toEqual({
      ok: false,
      message: EDIT_ONLY,
    });
  });
});

describe("sentenceSections", () => {
  it("gives each heading's sentence ids, for readers too", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
    const response = await sentenceSections(context);
    expect(response).toEqual({
      ok: true,
      sections: pageSections(doc).map(({ heading, from, to }) => ({
        heading,
        from,
        to,
      })),
    });
  });

  it("is empty when the page text changed since the draft", async () => {
    vi.mocked(loadSentences).mockResolvedValue(sentences.slice(1));
    await expect(sentenceSections(context)).resolves.toEqual({
      ok: true,
      sections: [],
    });
  });

  it("is empty before the page has a draft", async () => {
    vi.mocked(loadDraft).mockResolvedValue(null);
    await expect(sentenceSections(context)).resolves.toEqual({
      ok: true,
      sections: [],
    });
  });
});

describe("modelSection", () => {
  it("queues a pass over the picked section's sentences", async () => {
    const response = await modelSection(context, { index: 7 }, NOW);
    expect(response.ok).toBe(true);
    const data = pageSections(doc)[7];
    expect(queueAiPass).toHaveBeenCalledWith(
      "524289",
      expect.objectContaining({ pageVersion: 3, sentences }),
      "acct-1",
      NOW,
      undefined,
      { from: data?.from, to: data?.to },
    );
  });

  it("refuses when the page text changed since the draft", async () => {
    vi.mocked(loadSentences).mockResolvedValue(sentences.slice(1));
    const response = await modelSection(context, { index: 1 }, NOW);
    expect(response).toEqual({
      ok: false,
      message: expect.stringMatching(/changed/) as unknown,
    });
    expect(queueAiPass).not.toHaveBeenCalled();
  });

  it("refuses a bad index without reading the page", async () => {
    for (const request of [{ index: -1 }, { index: 1.5 }, {}, null]) {
      const response = await modelSection(context, request, NOW);
      expect(response.ok).toBe(false);
    }
    expect(readPage).not.toHaveBeenCalled();
    const missing = await modelSection(context, { index: 99 }, NOW);
    expect(missing.ok).toBe(false);
    expect(queueAiPass).not.toHaveBeenCalled();
  });

  it("says so when the daily cap is used", async () => {
    vi.mocked(queueAiPass).mockResolvedValue("capped");
    const response = await modelSection(context, { index: 1 }, NOW);
    expect(response.ok && response.notice).toMatch(/today/);
  });
});

describe("draftThreats on an unchanged page", () => {
  it("keeps rule threats on the parts of the saved model", async () => {
    const hash = textHash({ pageTitle: page.title, sentences });
    const api = sentences.find(({ text }) =>
      text.startsWith("The Refunds API is public"),
    );
    vi.mocked(loadSystemModel).mockResolvedValue({
      status: "ready",
      textHash: hash,
      message: null,
      model: {
        components: [
          {
            id: "c1",
            name: "Refunds API",
            kind: "process",
            boundary: null,
            source: [api?.sid ?? ""],
          },
        ],
        flows: [],
        boundaries: [],
        assumptions: [],
      },
    });
    await draftThreats(context, NOW);
    const draft = vi.mocked(saveDraft).mock.calls[0]?.[1];
    const rate = draft?.threats.find(
      ({ id }) => id === "public-endpoint-rate-limit",
    );
    expect(rate?.part).toBe("Refunds API");
  });
});
