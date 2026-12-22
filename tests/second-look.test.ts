import { beforeEach, describe, expect, it, vi } from "vitest";
import { EXTRACT_VERSION } from "../prompts/extract-v1";
import { EDIT_ONLY } from "../src/api/macro-context";
import { checkChangedParts } from "../src/api/second-look";
import type { ReviewedThreat, SavedDraft, Threat } from "../src/api/types";
import { CHANGED_VERSION, queueAiPass } from "../src/draft/ai-job";
import { draftPartsWithAi } from "../src/draft/ai-pass";
import { textHash } from "../src/draft/text-hash";
import { runChangedPass } from "../src/drift/changed-pass";
import type { PartChange } from "../src/drift/diff";
import type { SystemModel } from "../src/extract/model";
import { readAccess, readPage, type PageBody } from "../src/page/read-page";
import { failAiPass, finishAiPass } from "../src/store/ai-jobs";
import {
  carryForward,
  loadDraft,
  loadSentences,
  saveDraft,
} from "../src/store/drafts";
import { clearDrift, loadDrift, type Drift } from "../src/store/drift";
import { loadSystemModel, saveSystemModel } from "../src/store/system-model";

vi.mock("../src/draft/ai-job", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  queueAiPass: vi.fn(),
}));
vi.mock("../src/draft/ai-pass", () => ({ draftPartsWithAi: vi.fn() }));
vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readAccess: vi.fn(),
  readPage: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  carryForward: vi.fn(),
  loadDraft: vi.fn(),
  loadSentences: vi.fn(),
  saveDraft: vi.fn(),
}));
vi.mock("../src/store/drift", () => ({
  loadDrift: vi.fn(),
  clearDrift: vi.fn(),
}));
vi.mock("../src/store/system-model", () => ({
  loadSystemModel: vi.fn(),
  saveSystemModel: vi.fn(),
}));
vi.mock("../src/store/ai-jobs", () => ({
  loadAiPass: vi.fn(),
  failAiPass: vi.fn(),
  finishAiPass: vi.fn(),
}));
vi.mock("../src/store/jira", () => ({ loadTarget: vi.fn() }));

const NOW = new Date("2026-12-05T10:00:00Z");
const context = {
  accountId: "acct-1",
  extension: { content: { id: "524289", type: "page" } },
};

const paragraph = (text: string): object => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
// The edit adds a sentence first, so every old sentence id shifts by one.
const editedTexts = [
  "A fraud check reviews each refund.",
  "The ledger keeps every refund.",
  "The refunds API takes refunds.",
];
const page: PageBody = {
  title: "Refunds",
  version: 5,
  doc: { type: "doc", content: editedTexts.map(paragraph) } as PageBody["doc"],
};
const editedSentences = editedTexts.map((text, i) => ({
  sid: `s${String(i + 1)}`,
  text,
}));
const editedHash = textHash({
  pageTitle: "Refunds",
  sentences: editedSentences,
});

const component = (
  id: string,
  name: string,
  source: string[],
): SystemModel["components"][number] => ({
  id,
  name,
  kind: "process",
  boundary: null,
  source,
});
const editedModel: SystemModel = {
  components: [
    component("c1", "Fraud check", ["s1"]),
    component("c2", "Ledger", ["s2"]),
    component("c3", "Refunds API", ["s3"]),
  ],
  flows: [],
  boundaries: [],
  assumptions: [],
};
const changes: PartChange[] = [
  { change: "added", kind: "component", name: "Fraud check", ends: [] },
];

const reviewedThreat = (
  id: string,
  part: string,
  quotes: string[],
  overrides: Partial<ReviewedThreat> = {},
): ReviewedThreat =>
  ({
    id,
    part,
    quotes,
    source: quotes.map((_, i) => `s${String(i + 1)}`),
    origin: "ai",
    current: true,
    review: { status: "accepted" },
    ...overrides,
  }) as ReviewedThreat;

const onLedger = reviewedThreat("ai-ledger", "Ledger", [
  "The ledger keeps every refund.",
]);
const onApi = reviewedThreat(
  "ai-api",
  "refunds api",
  ["The refunds API takes refunds."],
  { review: { status: "draft" } as ReviewedThreat["review"] },
);
const onFraud = reviewedThreat("ai-fraud", "Fraud check", ["Old text."]);
const lostQuote = reviewedThreat("ai-lost", "Ledger", ["A removed sentence."]);
const stale = reviewedThreat(
  "ai-stale",
  "Ledger",
  ["The ledger keeps every refund."],
  { current: false },
);
const saved: SavedDraft = {
  pageTitle: "Refunds",
  pageVersion: 4,
  notes: [],
  threats: [onLedger, onApi, onFraud, lostQuote, stale],
};
const drift: Drift = {
  status: "ready",
  pageVersion: 5,
  textHash: editedHash,
  baseHash: "b".repeat(64),
  changes,
  removedQuotes: ["ai-lost"],
  model: editedModel,
  message: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(readAccess).mockResolvedValue({ canEdit: true });
  vi.mocked(readPage).mockResolvedValue(page);
  vi.mocked(loadDraft).mockResolvedValue(saved);
  vi.mocked(loadSentences).mockResolvedValue(editedSentences);
  vi.mocked(loadDrift).mockResolvedValue(drift);
  vi.mocked(loadSystemModel).mockResolvedValue({
    status: "ready",
    textHash: drift.baseHash,
    message: null,
    model: editedModel,
  });
  vi.mocked(queueAiPass).mockResolvedValue("queued");
  vi.mocked(finishAiPass).mockResolvedValue(true);
});

describe("checkChangedParts", () => {
  it("carries threats on unchanged parts forward and asks for a pass", async () => {
    const response = await checkChangedParts(context, NOW);
    expect(response.ok).toBe(true);
    // Not the threat on the new part, the one whose sentence went, or
    // one the latest draft no longer found. Ids follow the new order.
    expect(carryForward).toHaveBeenCalledWith(
      "524289",
      [
        { id: "ai-ledger", source: ["s2"] },
        { id: "ai-api", source: ["s3"] },
      ],
      5,
    );
    expect(vi.mocked(carryForward).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(saveDraft).mock.invocationCallOrder[0] ?? 0,
    );
    const draft = vi.mocked(saveDraft).mock.calls[0]?.[1];
    expect(draft?.pageVersion).toBe(5);
    expect(draft?.sentences).toEqual(editedSentences);
    expect(queueAiPass).toHaveBeenCalledWith(
      "524289",
      draft,
      "acct-1",
      NOW,
      undefined,
      null,
      CHANGED_VERSION,
    );
  });

  it("keeps the pass on the section the model was drawn for", async () => {
    vi.mocked(loadSystemModel).mockResolvedValue({
      status: "ready",
      textHash: drift.baseHash,
      message: null,
      model: editedModel,
      jobVersion: "draft-v2@s2-s3",
    });
    await checkChangedParts(context, NOW);
    // The page has no headings, so its one section is the whole of it.
    expect(vi.mocked(queueAiPass).mock.calls[0]?.[6]).toBe(
      `${CHANGED_VERSION}@s1-s3`,
    );
  });

  it("is only for people who can edit the page", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });
    await expect(checkChangedParts(context, NOW)).resolves.toEqual({
      ok: false,
      message: EDIT_ONLY,
    });
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it("refuses when the page changed again since the comparison", async () => {
    vi.mocked(readPage).mockResolvedValue({
      ...page,
      doc: {
        type: "doc",
        content: [paragraph("Yet another edit.")],
      } as PageBody["doc"],
    });
    const response = await checkChangedParts(context, NOW);
    expect(response.ok).toBe(false);
    expect(saveDraft).not.toHaveBeenCalled();
    expect(queueAiPass).not.toHaveBeenCalled();
  });

  it("says plainly when the page's cooldown kept the pass from starting", async () => {
    vi.mocked(queueAiPass).mockResolvedValue("cooldown");
    const response = await checkChangedParts(context, NOW);
    expect(response.ok && response.notice).toMatch(/less than 2 minutes ago/);
  });

  it("refuses a second look against a model that was replaced", async () => {
    vi.mocked(loadSystemModel).mockResolvedValue({
      status: "ready",
      textHash: "c".repeat(64),
      message: null,
      model: editedModel,
    });
    const response = await checkChangedParts(context, NOW);
    expect(response.ok).toBe(false);
    expect(readPage).not.toHaveBeenCalled();
  });
});

describe("runChangedPass", () => {
  const key = {
    pageId: "524289",
    pageVersion: 5,
    textHash: editedHash,
    promptVersion: CHANGED_VERSION,
  };
  const drafted = [{ id: "ai-fraud-new", part: "Fraud check" }] as Threat[];
  const clock = (): Date => NOW;
  const ruleOnFraud = reviewedThreat("rule-fraud", "Fraud check", ["x"], {
    origin: "rule",
  });
  const ruleOnLedger = reviewedThreat("rule-ledger", "Ledger", ["y"], {
    origin: "rule",
  });
  const editedDraft: SavedDraft = {
    ...saved,
    pageVersion: 5,
    threats: [onLedger, onApi, ruleOnFraud, ruleOnLedger],
  };

  it("drafts only the changed parts and keeps threats on the others", async () => {
    vi.mocked(draftPartsWithAi).mockResolvedValue({
      threats: drafted,
      dropped: 0,
    });
    await runChangedPass(key, editedDraft, editedSentences, clock);
    expect(saveSystemModel).toHaveBeenCalledWith(
      key,
      EXTRACT_VERSION,
      "ready",
      editedModel,
      null,
      NOW,
    );
    expect(draftPartsWithAi).toHaveBeenCalledWith(
      "Refunds",
      editedSentences,
      [expect.objectContaining({ name: "Fraud check" })],
      [ruleOnFraud],
    );
    // Reviewed and unreviewed threats on unchanged parts are neither
    // redrafted nor removed.
    expect(finishAiPass).toHaveBeenCalledWith(
      key,
      drafted,
      editedSentences,
      NOW,
      [],
      0,
      ["ai-ledger", "ai-api"],
    );
    expect(clearDrift).toHaveBeenCalledWith("524289");
  });

  it("calls no model when only removed parts changed", async () => {
    vi.mocked(loadDrift).mockResolvedValue({
      ...drift,
      changes: [
        { change: "removed", kind: "component", name: "Partner", ends: [] },
      ],
    });
    await runChangedPass(key, editedDraft, editedSentences, clock);
    expect(draftPartsWithAi).not.toHaveBeenCalled();
    expect(finishAiPass).toHaveBeenCalledWith(
      key,
      [],
      editedSentences,
      NOW,
      [],
      0,
      ["ai-ledger", "ai-api"],
    );
  });

  it("reads only the section its version names", async () => {
    vi.mocked(draftPartsWithAi).mockResolvedValue({
      threats: drafted,
      dropped: 0,
    });
    await runChangedPass(
      { ...key, promptVersion: `${CHANGED_VERSION}@s1-s2` },
      editedDraft,
      editedSentences,
      clock,
    );
    expect(vi.mocked(draftPartsWithAi).mock.calls[0]?.[1]).toEqual(
      editedSentences.slice(0, 2),
    );
    expect(vi.mocked(finishAiPass).mock.calls[0]?.[2]).toEqual(editedSentences);
  });

  it("fails without a matching second look", async () => {
    vi.mocked(loadDrift).mockResolvedValue({
      ...drift,
      textHash: "d".repeat(64),
    });
    await runChangedPass(key, editedDraft, editedSentences, clock);
    expect(failAiPass).toHaveBeenCalledWith(key, expect.any(String), NOW);
    expect(saveSystemModel).not.toHaveBeenCalled();
    expect(finishAiPass).not.toHaveBeenCalled();
  });
});
