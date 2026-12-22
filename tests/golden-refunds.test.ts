import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROMPT_VERSION, TOOL_NAME } from "../prompts/draft-v2";
import { EXTRACT_TOOL, EXTRACT_VERSION } from "../prompts/extract-v1";
import refunds from "../samples/refunds-service.adf.json";
import { draftFromPage } from "../src/api/draft-threats";
import type { ReviewedThreat, Threat } from "../src/api/types";
import { runAiPass, textHash } from "../src/draft/ai-job";
import { EXTRACT_MODEL } from "../src/extract/ai-pass";
import { finishAiPass, startAiPass } from "../src/store/ai-jobs";
import { loadDraft, loadSentences } from "../src/store/drafts";
import { saveSystemModel } from "../src/store/system-model";

// The golden test from docs/architecture.md: the refunds sample yields its
// six threats, each on a named part of its system model. The model calls
// are mocked with answers shaped like a good extraction and draft, so this
// checks Rebar's own checks and wiring, not how well the models do.

const chat = vi.hoisted(() => vi.fn());
vi.mock("@forge/llm", () => ({ chat }));
vi.mock("@forge/events", () => ({ Queue: vi.fn() }));
vi.mock("../src/store/ai-jobs", () => ({
  startAiPass: vi.fn(),
  finishAiPass: vi.fn(),
  failAiPass: vi.fn(),
  requestAiPass: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(),
}));
vi.mock("../src/store/system-model", () => ({
  saveSystemModel: vi.fn(),
}));

const draft = draftFromPage({
  title: "Refunds service",
  version: 3,
  doc: refunds,
});
const key = {
  pageId: "524289",
  pageVersion: 3,
  textHash: textHash(draft),
  promptVersion: PROMPT_VERSION,
};
const NOW = new Date("2026-12-05T12:00:00Z");

/** The id of the one sentence that contains a phrase. */
function sid(phrase: string): string {
  const found = draft.sentences.filter(({ text }) => text.includes(phrase));
  expect(found, phrase).toHaveLength(1);
  return found[0]?.sid ?? "";
}

const extraction = (): unknown => ({
  boundaries: [
    { id: "b1", name: "Public internet", source: [sid("call it directly")] },
    { id: "b2", name: "Support tool", source: [sid("Page in the support")] },
  ],
  components: [
    {
      id: "c1",
      name: "Customer",
      kind: "external",
      boundary: "b1",
      source: [sid("picks an order")],
    },
    {
      id: "c2",
      name: "Refunds API",
      kind: "process",
      source: [sid("Refunds API: Public endpoint"), sid("call it directly")],
    },
    {
      id: "c3",
      name: "Refund worker",
      kind: "process",
      source: [sid("worker sends the order ID"), sid("marks the refund")],
    },
    {
      id: "c4",
      name: "Payment provider",
      kind: "external",
      source: [sid("holds the original charge"), sid("/refunds/callback")],
    },
    {
      id: "c5",
      name: "Refunds database",
      kind: "store",
      source: [sid("Stores every refund"), sid("full card details")],
    },
    {
      id: "c6",
      name: "Admin screen",
      kind: "process",
      boundary: "b2",
      source: [sid("for any order from the admin"), sid("including one they")],
    },
    {
      id: "c7",
      name: "Support agent",
      kind: "external",
      boundary: "b2",
      source: [sid("including one they")],
    },
  ],
  flows: [
    {
      id: "f1",
      from: "c1",
      to: "c2",
      data: "Refund request",
      source: [sid("picks an order")],
    },
    {
      id: "f2",
      from: "c2",
      to: "c5",
      data: "Pending refund",
      source: [sid("saves a pending refund")],
    },
    {
      id: "f3",
      from: "c3",
      to: "c4",
      data: "Order ID and amount",
      source: [sid("worker sends the order ID")],
    },
    {
      id: "f4",
      from: "c4",
      to: "c3",
      data: "Refund status callback",
      source: [sid("/refunds/callback")],
    },
    {
      id: "f5",
      from: "c7",
      to: "c6",
      data: "Refund approval",
      source: [sid("including one they")],
    },
  ],
  assumptions: [
    {
      text: "Only support agents reach the admin screen",
      source: [sid("Page in the support")],
    },
  ],
});

const aiThreat = (
  fields: Record<string, unknown>,
): Record<string, unknown> => ({
  title: "Refund status can be changed by a forged worker call",
  attackStory: ["Find the worker", "Send a forged status", "Refund marked"],
  likelihood: { level: "low", why: "Needs inside access" },
  impact: { level: "medium", why: "Wrong refund status" },
  mitigation: "Sign worker messages and check the refund status.",
  acceptanceCriteria: ["A forged status update is rejected"],
  ...fields,
});

const answer = (name: string, args: unknown): object => ({
  choices: [
    {
      finish_reason: "tool_use",
      message: {
        role: "assistant",
        content: "",
        tool_calls: [
          {
            id: "call-1",
            type: "function",
            index: 0,
            function: { name, arguments: args },
          },
        ],
      },
    },
  ],
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(startAiPass).mockResolvedValue(true);
  vi.mocked(loadDraft).mockResolvedValue({
    pageTitle: draft.pageTitle,
    pageVersion: draft.pageVersion,
    notes: [],
    threats: draft.threats.map((threat): ReviewedThreat => ({
      ...threat,
      quotes: [],
      review: {
        status: "draft",
        dismissReason: null,
        reviewedBy: null,
        reviewedAt: null,
      },
      current: true,
      story: null,
    })),
  });
  vi.mocked(loadSentences).mockResolvedValue(draft.sentences);
  chat.mockImplementation(({ model }: { model: string }) =>
    Promise.resolve(
      model === EXTRACT_MODEL
        ? answer(EXTRACT_TOOL, extraction())
        : answer(TOOL_NAME, {
            threats: [
              // Kept: a T threat on a process, citing its own sentence.
              aiThreat({
                componentId: "c3",
                stride: "T",
                source: [sid("marks the refund")],
              }),
              // Dropped: T doesn't fit an outside party.
              aiThreat({
                componentId: "c4",
                stride: "T",
                source: [sid("/refunds/callback")],
              }),
              // Dropped: repeats the rule pack's rate limit threat.
              aiThreat({
                componentId: "c2",
                stride: "D",
                title: "Refund endpoint can be flooded",
                source: [sid("call it directly")],
              }),
            ],
          }),
    ),
  );
});

describe("the refunds sample through the AI pass", () => {
  it("yields its six threats, each on a named part", async () => {
    await runAiPass({ body: key }, () => NOW);
    expect(saveSystemModel).toHaveBeenCalledWith(
      key,
      EXTRACT_VERSION,
      "ready",
      expect.objectContaining({ components: expect.any(Array) as unknown }),
      null,
      NOW,
    );
    const call = vi.mocked(finishAiPass).mock.calls[0];
    const tied = (call?.[4] ?? []) as Threat[];
    const named = new Map(tied.map((threat) => [threat.id, threat.part]));
    const onParts = draft.threats.map(({ id, stride, part }) => [
      stride,
      named.get(id) ?? part,
    ]);
    expect(onParts.sort()).toEqual(
      [
        ["T", "Refunds API"],
        ["S", "Payment provider"],
        ["R", "Admin screen"],
        ["D", "Refunds API"],
        ["E", "Admin screen"],
        ["I", "Refunds database"],
      ].sort(),
    );
  });

  it("keeps only AI threats whose letter fits their part", async () => {
    await runAiPass({ body: key }, () => NOW);
    const ai = (vi.mocked(finishAiPass).mock.calls[0]?.[1] ?? []) as Threat[];
    expect(ai.map(({ stride, part }) => [stride, part])).toEqual([
      ["T", "Refund worker"],
    ]);
  });

  it("asks each part only its own letters", async () => {
    await runAiPass({ body: key }, () => NOW);
    const draftCall = chat.mock.calls.find(
      ([request]) => (request as { model: string }).model !== EXTRACT_MODEL,
    )?.[0] as { messages: { content: string }[] };
    const parts = draftCall.messages[1]?.content ?? "";
    expect(parts).toMatch(/c1 \| external \| Customer \| letters S R \|/);
    expect(parts).toMatch(/\| Refunds database \| letters T I D \|/);
    expect(parts).toMatch(/\| Refunds API \| letters S T R I D E \|/);
  });
});
