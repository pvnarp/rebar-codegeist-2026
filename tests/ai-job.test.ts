import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROMPT_VERSION } from "../prompts/draft-v2";
import type { Draft, ReviewedThreat, SavedDraft } from "../src/api/types";
import {
  passVersion,
  queueAiPass,
  runAiPass,
  sentencesFor,
  textHash,
} from "../src/draft/ai-job";
import {
  CHANGED_VERSION,
  changedVersion,
  isChangedPass,
  sectionOf,
} from "../src/draft/pass-version";
import { draftPartsWithAi, draftWithAi } from "../src/draft/ai-pass";
import { runExtraction } from "../src/extract/job";
import {
  failAiPass,
  finishAiPass,
  requestAiPass,
  startAiPass,
} from "../src/store/ai-jobs";
import { loadDraft, loadSentences } from "../src/store/drafts";

vi.mock("@forge/events", () => ({ Queue: vi.fn() }));
vi.mock("../src/draft/ai-pass", () => ({
  draftWithAi: vi.fn(),
  draftPartsWithAi: vi.fn(),
}));
vi.mock("../src/extract/job", () => ({ runExtraction: vi.fn() }));
vi.mock("../src/store/ai-jobs", () => ({
  requestAiPass: vi.fn(),
  startAiPass: vi.fn(),
  finishAiPass: vi.fn(),
  failAiPass: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(),
}));

const NOW = new Date("2026-11-11T12:00:00Z");
const draft: Draft = {
  pageTitle: "Refunds",
  pageVersion: 4,
  sentences: [{ sid: "s1", text: "The worker calls the provider." }],
  threats: [],
  notes: [],
};
const key = {
  pageId: "524289",
  pageVersion: 4,
  textHash: textHash(draft),
  promptVersion: PROMPT_VERSION,
};

const saved = (threats: Partial<ReviewedThreat>[]): SavedDraft => ({
  pageTitle: "Refunds",
  pageVersion: 4,
  notes: [],
  threats: threats as ReviewedThreat[],
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});

describe("textHash", () => {
  it("is the same for the same text and changes with it", () => {
    expect(textHash(draft)).toMatch(/^[0-9a-f]{64}$/);
    expect(textHash({ ...draft })).toBe(textHash(draft));
    expect(
      textHash({ ...draft, sentences: [{ sid: "s1", text: "Changed." }] }),
    ).not.toBe(textHash(draft));
    expect(textHash({ ...draft, pageTitle: "Other" })).not.toBe(
      textHash(draft),
    );
  });
});

describe("queueAiPass", () => {
  const queue = { push: vi.fn() };

  it("pushes the job when the store says to queue it", async () => {
    vi.mocked(requestAiPass).mockResolvedValue("queued");
    queue.push.mockResolvedValue({ jobId: "j1" });
    await expect(
      queueAiPass("524289", draft, "acct-1", NOW, queue),
    ).resolves.toBe("queued");
    expect(requestAiPass).toHaveBeenCalledWith(key, "acct-1", NOW);
    expect(queue.push).toHaveBeenCalledWith({ body: key });
  });

  it.each(["cached", "busy", "capped"] as const)(
    "pushes nothing when the store says %s",
    async (request) => {
      vi.mocked(requestAiPass).mockResolvedValue(request);
      await queueAiPass("524289", draft, "acct-1", NOW, queue);
      expect(queue.push).not.toHaveBeenCalled();
    },
  );

  it("skips a page with no text", async () => {
    await expect(
      queueAiPass("524289", { ...draft, sentences: [] }, "acct-1", NOW, queue),
    ).resolves.toBe("skipped");
    expect(requestAiPass).not.toHaveBeenCalled();
  });

  it("records a failure to queue instead of throwing", async () => {
    vi.mocked(requestAiPass).mockResolvedValue("queued");
    queue.push.mockRejectedValue(new Error("queue down"));
    await queueAiPass("524289", draft, "acct-1", NOW, queue);
    expect(failAiPass).toHaveBeenCalledWith(key, expect.any(String), NOW);
  });
});

describe("runAiPass", () => {
  const ruleThreat = { id: "rule-a", origin: "rule" as const, current: true };
  const oldRule = { id: "rule-b", origin: "rule" as const, current: false };
  const aiThreat = { id: "ai-a", origin: "ai" as const, current: true };

  beforeEach(() => {
    vi.mocked(startAiPass).mockResolvedValue(true);
    vi.mocked(loadDraft).mockResolvedValue(
      saved([ruleThreat, oldRule, aiThreat]),
    );
    vi.mocked(loadSentences).mockResolvedValue(draft.sentences);
    vi.mocked(runExtraction).mockResolvedValue(null);
  });

  it("drafts with the current rule threats and saves what passes", async () => {
    const result = { threats: [], dropped: 2 };
    vi.mocked(draftWithAi).mockResolvedValue(result);
    await runAiPass({ body: key }, () => NOW);
    expect(draftWithAi).toHaveBeenCalledWith("Refunds", draft.sentences, [
      ruleThreat,
    ]);
    expect(finishAiPass).toHaveBeenCalledWith(
      key,
      [],
      draft.sentences,
      NOW,
      [],
      2,
    );
    expect(failAiPass).not.toHaveBeenCalled();
  });

  it("runs the extraction pass before the draft", async () => {
    vi.mocked(draftWithAi).mockResolvedValue({ threats: [], dropped: 0 });
    const clock = (): Date => NOW;
    await runAiPass({ body: key }, clock);
    expect(runExtraction).toHaveBeenCalledWith(
      key,
      "Refunds",
      draft.sentences,
      clock,
    );
  });

  it("extracts nothing when a newer draft has replaced the pass", async () => {
    vi.mocked(startAiPass).mockResolvedValue(false);
    await runAiPass({ body: key }, () => NOW);
    expect(runExtraction).not.toHaveBeenCalled();
  });

  it("ignores an event without a usable body", async () => {
    await runAiPass({ body: { ...key, pageId: "../x" } });
    await runAiPass({ body: { ...key, textHash: "short" } });
    await runAiPass({});
    expect(startAiPass).not.toHaveBeenCalled();
  });

  it("stops when a newer draft has replaced the pass", async () => {
    vi.mocked(startAiPass).mockResolvedValue(false);
    await runAiPass({ body: key }, () => NOW);
    expect(draftWithAi).not.toHaveBeenCalled();
  });

  it("fails the pass when the page moved to another version", async () => {
    vi.mocked(loadDraft).mockResolvedValue({ ...saved([]), pageVersion: 5 });
    await runAiPass({ body: key }, () => NOW);
    expect(draftWithAi).not.toHaveBeenCalled();
    expect(failAiPass).toHaveBeenCalled();
  });

  it("records a failed model call without rethrowing", async () => {
    vi.mocked(draftWithAi).mockRejectedValue(new Error("quota"));
    await expect(runAiPass({ body: key }, () => NOW)).resolves.toBeUndefined();
    expect(failAiPass).toHaveBeenCalledWith(
      key,
      expect.stringContaining("didn't finish"),
      NOW,
    );
  });

  it.each([401, 402, 403])(
    "says AI drafting is off when Forge refuses the model call with %i",
    async (status) => {
      // Forge LLM docs name no error for "not enabled" or "billing off",
      // so this is the ForgeLlmAPIError shape @forge/llm throws for a
      // refused request.
      const refused = Object.assign(new Error("Forbidden"), {
        name: "ForgeLlmAPIError",
        status,
        code: "FORBIDDEN",
      });
      vi.mocked(draftWithAi).mockRejectedValue(refused);
      await expect(
        runAiPass({ body: key }, () => NOW),
      ).resolves.toBeUndefined();
      expect(failAiPass).toHaveBeenCalledWith(
        key,
        "AI drafting is off on this site, so these threats come from Rebar's built-in rules.",
        NOW,
      );
    },
  );

  it("says so when the answer failed the checks", async () => {
    vi.mocked(draftWithAi).mockRejectedValue(new TypeError("bad shape"));
    await runAiPass({ body: key }, () => NOW);
    expect(failAiPass).toHaveBeenCalledWith(
      key,
      expect.stringContaining("didn't pass Rebar's checks"),
      NOW,
    );
  });
});

describe("runAiPass with a system model", () => {
  const sentences = [
    { sid: "s1", text: "Intro." },
    { sid: "s2", text: "The refunds API takes refund requests." },
    { sid: "s3", text: "The worker calls the provider." },
  ];
  const model = {
    components: [
      {
        id: "c1",
        name: "Refunds API",
        kind: "process" as const,
        boundary: null,
        source: ["s2"],
      },
    ],
    flows: [],
    boundaries: [],
    assumptions: [],
  };
  const ruleThreat = {
    id: "public-endpoint-rate-limit",
    part: "Public endpoint",
    stride: "D" as const,
    source: ["s2"],
    origin: "rule" as const,
    current: true,
  };

  beforeEach(() => {
    vi.mocked(startAiPass).mockResolvedValue(true);
    vi.mocked(loadDraft).mockResolvedValue(saved([ruleThreat]));
    vi.mocked(loadSentences).mockResolvedValue(sentences);
    vi.mocked(draftPartsWithAi).mockResolvedValue({ threats: [], dropped: 0 });
  });

  it("drafts per part and ties the rule threats to the parts", async () => {
    vi.mocked(runExtraction).mockResolvedValue(model);
    await runAiPass({ body: key }, () => NOW);
    expect(draftWithAi).not.toHaveBeenCalled();
    expect(draftPartsWithAi).toHaveBeenCalledWith(
      "Refunds",
      sentences,
      [
        {
          id: "c1",
          name: "Refunds API",
          kind: "process",
          letters: ["S", "T", "R", "I", "D", "E"],
          source: ["s2"],
        },
      ],
      [ruleThreat],
    );
    expect(finishAiPass).toHaveBeenCalledWith(
      key,
      [],
      sentences,
      NOW,
      [{ ...ruleThreat, part: "Refunds API" }],
      0,
    );
  });

  it("drafts over the whole text when the model has no parts", async () => {
    vi.mocked(runExtraction).mockResolvedValue({ ...model, components: [] });
    vi.mocked(draftWithAi).mockResolvedValue({ threats: [], dropped: 0 });
    await runAiPass({ body: key }, () => NOW);
    expect(draftPartsWithAi).not.toHaveBeenCalled();
    expect(draftWithAi).toHaveBeenCalled();
  });

  it("reads only the section a section pass names", async () => {
    vi.mocked(runExtraction).mockResolvedValue(model);
    const sectionKey = {
      ...key,
      promptVersion: passVersion({ from: "s2", to: "s3" }),
    };
    await runAiPass({ body: sectionKey }, () => NOW);
    const clock = vi.mocked(runExtraction).mock.calls[0]?.[3];
    expect(runExtraction).toHaveBeenCalledWith(
      sectionKey,
      "Refunds",
      sentences.slice(1),
      clock,
    );
    // Quotes still come from the whole page.
    expect(vi.mocked(finishAiPass).mock.calls[0]?.[2]).toEqual(sentences);
  });

  it("fails a section pass whose section isn't on the page", async () => {
    const sectionKey = {
      ...key,
      promptVersion: passVersion({ from: "s7", to: "s9" }),
    };
    await runAiPass({ body: sectionKey }, () => NOW);
    expect(runExtraction).not.toHaveBeenCalled();
    expect(failAiPass).toHaveBeenCalled();
  });
});

describe("passVersion and sentencesFor", () => {
  const sentences = [
    { sid: "s1", text: "A." },
    { sid: "s2", text: "B." },
    { sid: "s3", text: "C." },
  ];

  it("keys a section pass apart from the whole page, within the column", () => {
    expect(passVersion(null)).toBe(PROMPT_VERSION);
    const version = passVersion({ from: "s12", to: "s99999" });
    expect(version).not.toBe(PROMPT_VERSION);
    expect(version.length).toBeLessThanOrEqual(32);
  });

  it("keys a changed-parts pass by its section, within the column", () => {
    const version = changedVersion({ from: "s12345", to: "s99999" });
    expect(version.length).toBeLessThanOrEqual(32);
    expect(isChangedPass(version)).toBe(true);
    expect(sectionOf(version)).toEqual({ from: "s12345", to: "s99999" });
    expect(changedVersion(null)).toBe(CHANGED_VERSION);
    expect(isChangedPass(passVersion({ from: "s1", to: "s2" }))).toBe(false);
  });

  it("picks the section's sentences, or none when it is off the page", () => {
    expect(sentencesFor(PROMPT_VERSION, sentences)).toBe(sentences);
    expect(
      sentencesFor(passVersion({ from: "s2", to: "s3" }), sentences),
    ).toEqual(sentences.slice(1));
    expect(
      sentencesFor(passVersion({ from: "s3", to: "s2" }), sentences),
    ).toBeNull();
    expect(
      sentencesFor(passVersion({ from: "s2", to: "s4" }), sentences),
    ).toBeNull();
  });
});
