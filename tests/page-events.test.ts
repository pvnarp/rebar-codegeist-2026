import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewedThreat, SavedDraft } from "../src/api/types";
import { textHash } from "../src/draft/text-hash";
import { extractWithAi } from "../src/extract/ai-pass";
import type { SavedSystemModel, SystemModel } from "../src/extract/model";
import { announce } from "../src/live/page-channel";
import { readPageAsApp, type PageBody } from "../src/page/read-page";
import { loadDraft, loadSentences } from "../src/store/drafts";
import {
  claimDrift,
  clearDrift,
  deletePageData,
  finishDrift,
  startDrift,
} from "../src/store/drift";
import { loadSystemModel } from "../src/store/system-model";
import {
  isSecondLook,
  onPageDeleted,
  onPageUpdated,
  READ_RETRY_DELAYS_MS,
  runSecondLook,
} from "../src/triggers/page-events";
import { validateSystemModel } from "../src/validate/system-model";

vi.mock("../src/draft/ai-job", () => ({ queueAiPass: vi.fn() }));
vi.mock("../src/extract/ai-pass", () => ({ extractWithAi: vi.fn() }));
vi.mock("../src/live/page-channel", () => ({ announce: vi.fn() }));
vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readPageAsApp: vi.fn(),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(),
}));
vi.mock("../src/store/drift", () => ({
  claimDrift: vi.fn(),
  startDrift: vi.fn(),
  finishDrift: vi.fn(),
  clearDrift: vi.fn(),
  loadDrift: vi.fn(),
  deletePageData: vi.fn(),
}));
vi.mock("../src/store/system-model", () => ({ loadSystemModel: vi.fn() }));

const NOW = new Date("2026-12-05T10:00:00Z");
const clock = (): Date => NOW;
const queue = { push: vi.fn() };

const paragraph = (text: string): object => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
const pageOf = (version: number, ...texts: string[]): PageBody => ({
  title: "Refunds",
  version,
  doc: { type: "doc", content: texts.map(paragraph) } as PageBody["doc"],
});

const sentences = [
  { sid: "s1", text: "The refunds API takes refunds." },
  { sid: "s2", text: "Partners call it." },
];
const reviewedModel: SystemModel = {
  components: [
    {
      id: "c1",
      name: "Refunds API",
      kind: "process",
      boundary: null,
      source: ["s1"],
    },
  ],
  flows: [],
  boundaries: [],
  assumptions: [],
};
const reviewed: SavedSystemModel = {
  status: "ready",
  textHash: textHash({ pageTitle: "Refunds", sentences }),
  message: null,
  model: reviewedModel,
};
const threat = (id: string, quotes: string[]): ReviewedThreat =>
  ({ id, quotes, current: true }) as ReviewedThreat;
const saved: SavedDraft = {
  pageTitle: "Refunds",
  pageVersion: 3,
  notes: [],
  threats: [
    threat("t-kept", ["The refunds API takes refunds."]),
    threat("t-lost", ["Partners call it."]),
  ],
};
const event = (version = 4, extra: object = {}): object => ({
  eventType: "avi:confluence:updated:page",
  content: { id: "524289", type: "page", version: { number: version } },
  ...extra,
});
const edited = pageOf(
  4,
  "The refunds API takes refunds.",
  "A fraud check reviews each refund.",
);
const editedModel: SystemModel = {
  ...reviewedModel,
  components: [
    ...reviewedModel.components,
    {
      id: "c2",
      name: "Fraud check",
      kind: "process",
      boundary: null,
      source: ["s2"],
    },
  ],
};

const editedKey = {
  pageId: "524289",
  pageVersion: 4,
  textHash: textHash({
    pageTitle: "Refunds",
    sentences: [
      { sid: "s1", text: "The refunds API takes refunds." },
      { sid: "s2", text: "A fraud check reviews each refund." },
    ],
  }),
  baseHash: reviewed.textHash,
};
const queued = { body: { kind: "second-look", ...editedKey } };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(loadSystemModel).mockResolvedValue(reviewed);
  vi.mocked(loadDraft).mockResolvedValue(saved);
  vi.mocked(loadSentences).mockResolvedValue(sentences);
  vi.mocked(readPageAsApp).mockResolvedValue(edited);
  vi.mocked(startDrift).mockResolvedValue("started");
  vi.mocked(finishDrift).mockResolvedValue(true);
  queue.push.mockResolvedValue(undefined);
  vi.mocked(claimDrift).mockResolvedValue(true);
  vi.mocked(extractWithAi).mockResolvedValue({
    model: editedModel,
    dropped: 0,
    tooMany: false,
  });
});

describe("onPageUpdated", () => {
  it("records the edit and queues the model call instead of making it", async () => {
    await onPageUpdated(event(), clock, queue);
    expect(readPageAsApp).toHaveBeenCalledWith("524289");
    expect(startDrift).toHaveBeenCalledWith(editedKey, NOW);
    expect(queue.push).toHaveBeenCalledWith(queued);
    expect(extractWithAi).not.toHaveBeenCalled();
    expect(finishDrift).not.toHaveBeenCalled();
  });

  it("saves a failure when the queue refuses the job", async () => {
    queue.push.mockRejectedValue(new Error("queue down"));
    await expect(onPageUpdated(event(), clock, queue)).resolves.toBeUndefined();
    expect(finishDrift).toHaveBeenCalledWith(
      editedKey,
      { message: expect.any(String) as string },
      NOW,
    );
  });

  it("does nothing for a page without a reviewed model", async () => {
    vi.mocked(loadSystemModel).mockResolvedValue(null);
    await onPageUpdated(event(), clock, queue);
    expect(readPageAsApp).not.toHaveBeenCalled();
    expect(startDrift).not.toHaveBeenCalled();
  });

  it("does nothing while the model is for older text than the draft", async () => {
    vi.mocked(loadSentences).mockResolvedValue([
      { sid: "s1", text: "Newer draft text." },
    ]);
    await onPageUpdated(event(), clock, queue);
    expect(readPageAsApp).not.toHaveBeenCalled();
  });

  it("clears the second look when the text is back to the reviewed one", async () => {
    vi.mocked(readPageAsApp).mockResolvedValue(
      pageOf(5, ...sentences.map(({ text }) => text)),
    );
    await onPageUpdated(event(5), clock, queue);
    expect(clearDrift).toHaveBeenCalledWith("524289");
    expect(startDrift).not.toHaveBeenCalled();
    expect(extractWithAi).not.toHaveBeenCalled();
  });

  it("leaves a newer version to its own event", async () => {
    vi.mocked(readPageAsApp).mockResolvedValue({ ...edited, version: 5 });
    await onPageUpdated(event(4), clock, queue);
    expect(startDrift).not.toHaveBeenCalled();
  });

  it.each(["cached", "busy", "capped"] as const)(
    "queues nothing when the store says %s",
    async (start) => {
      vi.mocked(startDrift).mockResolvedValue(start);
      await onPageUpdated(event(), clock, queue);
      expect(queue.push).not.toHaveBeenCalled();
      expect(finishDrift).not.toHaveBeenCalled();
    },
  );

  it.each([
    null,
    {},
    { content: { id: "../1", type: "page" } },
    { content: { id: "1", type: "blogpost" } },
  ])("ignores an event it can't trust: %j", async (bad) => {
    await onPageUpdated(bad, clock, queue);
    expect(loadSystemModel).not.toHaveBeenCalled();
  });

  it("ignores the app's own edits", async () => {
    await onPageUpdated(event(4, { selfGenerated: true }), clock, queue);
    expect(loadSystemModel).not.toHaveBeenCalled();
    expect(queue.push).not.toHaveBeenCalled();
  });
});

describe("runSecondLook", () => {
  it("compares the edited version with the reviewed model and saves it", async () => {
    await runSecondLook(queued, clock);
    expect(readPageAsApp).toHaveBeenCalledWith("524289");
    expect(startDrift).not.toHaveBeenCalled();
    expect(finishDrift).toHaveBeenCalledWith(
      editedKey,
      {
        changes: [
          {
            change: "added",
            kind: "component",
            name: "Fraud check",
            ends: [],
          },
        ],
        removedQuotes: ["t-lost"],
        model: editedModel,
      },
      NOW,
    );
    expect(announce).toHaveBeenCalledWith("524289", {
      kind: "drift",
      pageVersion: 4,
    });
  });

  it("pays for no second model call when the queued look was already claimed", async () => {
    vi.mocked(claimDrift).mockResolvedValue(false);
    await runSecondLook(queued, clock);
    expect(claimDrift).toHaveBeenCalledWith(editedKey, NOW);
    expect(readPageAsApp).not.toHaveBeenCalled();
    expect(extractWithAi).not.toHaveBeenCalled();
    expect(finishDrift).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
  });

  it("stops when the page was edited again after it was queued", async () => {
    vi.mocked(readPageAsApp).mockResolvedValue(
      pageOf(5, "The refunds API takes refunds.", "Something else."),
    );
    await runSecondLook(queued, clock);
    expect(extractWithAi).not.toHaveBeenCalled();
    expect(finishDrift).not.toHaveBeenCalled();
  });

  it("stops when the model was reviewed again after it was queued", async () => {
    vi.mocked(loadSystemModel).mockResolvedValue({
      ...reviewed,
      textHash: "f".repeat(64),
    });
    await runSecondLook(queued, clock);
    expect(extractWithAi).not.toHaveBeenCalled();
  });

  it("saves a failure instead of throwing, and tells the open card", async () => {
    vi.mocked(extractWithAi).mockRejectedValue(new Error("model down"));
    await expect(runSecondLook(queued, clock)).resolves.toBeUndefined();
    expect(finishDrift).toHaveBeenCalledWith(
      expect.objectContaining({ pageId: "524289" }),
      { message: expect.any(String) as string },
      NOW,
    );
    expect(announce).toHaveBeenCalledWith("524289", {
      kind: "drift",
      pageVersion: 4,
    });
  });

  it("saves a note when the edited page has too many parts", async () => {
    vi.mocked(extractWithAi).mockResolvedValue({
      model: editedModel,
      dropped: 0,
      tooMany: true,
    });
    await runSecondLook(queued, clock);
    expect(finishDrift).toHaveBeenCalledWith(
      expect.anything(),
      { message: expect.stringContaining("too many") as string },
      NOW,
    );
  });

  it.each([{}, { kind: "second-look", pageId: "../1" }])(
    "ignores a body it can't trust: %j",
    async (body) => {
      await runSecondLook({ body }, clock);
      expect(readPageAsApp).not.toHaveBeenCalled();
    },
  );

  it("is told apart from an AI pass on the shared queue", () => {
    expect(isSecondLook(queued.body)).toBe(true);
    expect(isSecondLook({ ...editedKey, promptVersion: "draft-v2" })).toBe(
      false,
    );
    expect(isSecondLook(null)).toBe(false);
  });
});

/** The info lines logged, one string each. */
const infoLines = (): string[] =>
  vi.mocked(console.info).mock.calls.map((args) => String(args[0]));

/** A retry that records its waits instead of sleeping. */
const fakeRetry = (
  delays: number[],
): {
  delays: number[];
  sleep: (ms: number) => Promise<void>;
  slept: number[];
} => {
  const slept: number[] = [];
  return {
    delays,
    slept,
    sleep: (ms): Promise<void> => {
      slept.push(ms);
      return Promise.resolve();
    },
  };
};

describe("one log line per return in onPageUpdated", () => {
  const line = (reason: string): string =>
    `Second look for page 524289: ${reason}`;

  it.each([
    [
      "no threat model",
      (): void => {
        vi.mocked(loadSystemModel).mockResolvedValue(null);
      },
    ],
    [
      "threat model status is too_many",
      (): void => {
        vi.mocked(loadSystemModel).mockResolvedValue({
          ...reviewed,
          status: "too_many",
        });
      },
    ],
    [
      "no saved draft",
      (): void => {
        vi.mocked(loadDraft).mockResolvedValue(null);
      },
    ],
    [
      "threat model is for older text than the draft",
      (): void => {
        vi.mocked(loadSentences).mockResolvedValue([
          { sid: "s1", text: "Newer draft text." },
        ]);
      },
    ],
  ])("names the missing precondition: %s", async (reason, arrange) => {
    arrange();
    await onPageUpdated(event(), clock, queue);
    expect(infoLines()).toEqual([line(`skipped, ${reason}`)]);
  });

  it("says when the event names no page", async () => {
    await onPageUpdated({ content: { type: "page" } }, clock, queue);
    expect(infoLines()).toEqual([
      "Second look skipped: the event names no page",
    ]);
  });

  it("says when the edit is the app's own", async () => {
    await onPageUpdated(event(4, { selfGenerated: true }), clock, queue);
    expect(infoLines()).toEqual([line("skipped, the app's own edit")]);
  });

  it("says when the page is newer than the event", async () => {
    vi.mocked(readPageAsApp).mockResolvedValue({ ...edited, version: 5 });
    await onPageUpdated(event(4), clock, queue, fakeRetry([1]));
    expect(infoLines()).toEqual([
      line(
        "skipped, read version 5, newer than event version 4, which has its own event",
      ),
    ]);
  });

  it("says when the text is unchanged since review", async () => {
    vi.mocked(readPageAsApp).mockResolvedValue(
      pageOf(4, ...sentences.map(({ text }) => text)),
    );
    await onPageUpdated(event(4), clock, queue);
    expect(infoLines()).toEqual([line("skipped, text unchanged since review")]);
  });

  it.each(["cached", "busy", "cooldown", "page-capped", "capped"] as const)(
    "says why nothing was queued: %s",
    async (start) => {
      vi.mocked(startDrift).mockResolvedValue(start);
      await onPageUpdated(event(), clock, queue);
      expect(infoLines()).toEqual([line(`not queued, ${start}`)]);
    },
  );

  it("says it queued the look, and tells the open card", async () => {
    await onPageUpdated(event(), clock, queue);
    expect(infoLines()).toEqual([line("queued for version 4")]);
    expect(announce).toHaveBeenCalledWith("524289", {
      kind: "drift",
      pageVersion: 4,
    });
  });

  it("logs ids and reasons only, never page text", async () => {
    await onPageUpdated(event(), clock, queue);
    expect(infoLines()).toHaveLength(1);
    for (const text of infoLines()) {
      expect(text).not.toContain("fraud");
      expect(text).not.toContain("refunds");
    }
  });
});

describe("reading again when the page is older than the event", () => {
  it("queues the look when the second read has the event's version", async () => {
    vi.mocked(readPageAsApp)
      .mockResolvedValueOnce({ ...edited, version: 3 })
      .mockResolvedValueOnce(edited);
    const retry = fakeRetry([5, 10, 20]);
    await onPageUpdated(event(4), clock, queue, retry);
    expect(readPageAsApp).toHaveBeenCalledTimes(2);
    expect(retry.slept).toEqual([5]);
    expect(queue.push).toHaveBeenCalledWith(queued);
    expect(infoLines()).toEqual([
      "Second look for page 524289: read version 3, older than event version 4, reading again in 5 ms",
      "Second look for page 524289: queued for version 4",
    ]);
  });

  it("gives up after the last read and logs it", async () => {
    vi.mocked(readPageAsApp).mockResolvedValue({ ...edited, version: 3 });
    const retry = fakeRetry([5, 10, 20]);
    await onPageUpdated(event(4), clock, queue, retry);
    expect(readPageAsApp).toHaveBeenCalledTimes(4);
    expect(retry.slept).toEqual([5, 10, 20]);
    expect(startDrift).not.toHaveBeenCalled();
    expect(queue.push).not.toHaveBeenCalled();
    expect(infoLines().at(-1)).toBe(
      "Second look for page 524289: gave up, read version 3 after 4 reads, older than event version 4",
    );
  });

  it("waits 7 s at most by default", () => {
    expect(READ_RETRY_DELAYS_MS.reduce((sum, ms) => sum + ms, 0)).toBe(7000);
  });
});

describe("one log line per return in runSecondLook", () => {
  const line = (reason: string): string =>
    `Second look for page 524289: ${reason}`;

  it("says when the look was already taken", async () => {
    vi.mocked(claimDrift).mockResolvedValue(false);
    await runSecondLook(queued, clock);
    expect(infoLines()).toEqual([
      line("skipped, already taken or replaced by a newer edit"),
    ]);
  });

  it.each([
    [
      "page was edited again",
      (): void => {
        vi.mocked(readPageAsApp).mockResolvedValue(
          pageOf(5, "The refunds API takes refunds.", "Something else."),
        );
      },
    ],
    [
      "threat model was reviewed again",
      (): void => {
        vi.mocked(loadSystemModel).mockResolvedValue({
          ...reviewed,
          textHash: "f".repeat(64),
        });
      },
    ],
    [
      "no reviewed threat model",
      (): void => {
        vi.mocked(loadSystemModel).mockResolvedValue(null);
      },
    ],
    [
      "no saved draft",
      (): void => {
        vi.mocked(loadDraft).mockResolvedValue(null);
      },
    ],
  ])("says why an old look stopped: %s", async (reason, arrange) => {
    arrange();
    await runSecondLook(queued, clock);
    expect(infoLines()).toEqual([line(`skipped, ${reason}`)]);
  });

  it("says it finished and how many parts changed", async () => {
    await runSecondLook(queued, clock);
    expect(infoLines()).toEqual([line("finished, parts changed: 1")]);
  });

  it("says it finished with too many parts, and tells the open card", async () => {
    vi.mocked(extractWithAi).mockResolvedValue({
      model: editedModel,
      dropped: 0,
      tooMany: true,
    });
    await runSecondLook(queued, clock);
    expect(infoLines()).toEqual([line("finished, too many parts to compare")]);
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it("says when a newer edit replaced the finished look", async () => {
    vi.mocked(finishDrift).mockResolvedValue(false);
    await runSecondLook(queued, clock);
    expect(infoLines()).toEqual([
      line("finished, but a newer edit replaced it"),
    ]);
    expect(announce).not.toHaveBeenCalled();
  });

  it("says it failed and saved the message", async () => {
    vi.mocked(extractWithAi).mockRejectedValue(new Error("model down"));
    await runSecondLook(queued, clock);
    expect(infoLines()).toEqual([
      line("failed, saved the message for the card"),
    ]);
  });
});

describe("runSecondLook on real edits", () => {
  type Part = SystemModel["components"][number];
  type Flow = SystemModel["flows"][number];
  const part = (
    id: string,
    name: string,
    source: string[],
    kind: Part["kind"] = "process",
  ): Part => ({ id, name, kind, boundary: null, source });
  const flow = (
    id: string,
    from: string,
    to: string,
    data: string,
    source: string[],
  ): Flow => ({ id, from, to, data, crossesBoundary: false, source });
  const modelOf = (components: Part[], flows: Flow[] = []): SystemModel => ({
    components,
    flows,
    boundaries: [],
    assumptions: [],
  });
  const numbered = (texts: string[]): { sid: string; text: string }[] =>
    texts.map((text, i) => ({ sid: `s${String(i + 1)}`, text }));

  /**
   * Runs a second look after an edit. The AI's answer goes through the
   * real checks, with the cap the second look asks for.
   */
  const look = async (
    review: { texts: string[]; model: SystemModel; jobVersion?: string },
    after: { page: PageBody; texts: string[]; answer: SystemModel },
  ): Promise<{
    outcome: Parameters<typeof finishDrift>[1];
    read: string[];
  }> => {
    const before = numbered(review.texts);
    const baseHash = textHash({ pageTitle: "Refunds", sentences: before });
    vi.mocked(loadSentences).mockResolvedValue(before);
    vi.mocked(loadSystemModel).mockResolvedValue({
      ...reviewed,
      textHash: baseHash,
      model: review.model,
      ...(review.jobVersion === undefined
        ? {}
        : { jobVersion: review.jobVersion }),
    });
    vi.mocked(readPageAsApp).mockResolvedValue(after.page);
    vi.mocked(extractWithAi).mockImplementation((_title, read, redraw) =>
      Promise.resolve(
        validateSystemModel(after.answer, read, redraw?.maxParts),
      ),
    );
    await runSecondLook(
      {
        body: {
          kind: "second-look",
          pageId: "524289",
          pageVersion: 4,
          textHash: textHash({
            pageTitle: "Refunds",
            sentences: numbered(after.texts),
          }),
          baseHash,
        },
      },
      clock,
    );
    const outcome = vi.mocked(finishDrift).mock.calls[0]?.[1];
    if (outcome === undefined) {
      throw new Error("The second look saved nothing.");
    }
    return {
      outcome,
      read:
        vi.mocked(extractWithAi).mock.calls[0]?.[1].map(({ text }) => text) ??
        [],
    };
  };
  const changesOf = (outcome: Parameters<typeof finishDrift>[1]): string[] =>
    "changes" in outcome
      ? outcome.changes.map(({ name, change }) => `${name}: ${change}`)
      : [outcome.message];

  const serviceText = (n: number): string =>
    `Service ${String(n)} handles step ${String(n)} of the order.`;
  const services = (count: number): { texts: string[]; model: SystemModel } => {
    const ns = Array.from({ length: count }, (_, i) => i + 1);
    return {
      texts: ns.map(serviceText),
      model: modelOf(
        ns.map((n) =>
          part(`c${String(n)}`, `Service ${String(n)}`, [`s${String(n)}`]),
        ),
      ),
    };
  };
  const lookAt = (count: number): ReturnType<typeof look> => {
    const { texts, model } = services(count);
    return look(services(15), {
      page: pageOf(4, ...texts),
      texts,
      answer: model,
    });
  };

  it("compares a redraw of 16 parts with a reviewed model of 15", async () => {
    const { outcome } = await lookAt(16);
    expect(changesOf(outcome)).toEqual(["Service 16: added"]);
  });

  it("compares up to 20 parts and shows the too-many message over that", async () => {
    const twenty = await lookAt(20);
    expect(changesOf(twenty.outcome)).toHaveLength(5);
    vi.mocked(finishDrift).mockClear();
    const over = await lookAt(21);
    expect(changesOf(over.outcome)).toEqual([
      expect.stringContaining("too many parts"),
    ]);
  });

  it.each([
    { reviewedParts: 12, redrawn: 18, added: [13, 14, 15, 16, 17, 18] },
    { reviewedParts: 14, redrawn: 16, added: [15, 16] },
    { reviewedParts: 14, redrawn: 15, added: [15] },
    { reviewedParts: 15, redrawn: 20, added: [16, 17, 18, 19, 20] },
    { reviewedParts: 15, redrawn: 21, added: null },
  ])(
    "compares up to 20 parts with any reviewed model: $reviewedParts parts, redrawn as $redrawn",
    async ({ reviewedParts, redrawn, added }) => {
      const { texts, model } = services(redrawn);
      const { outcome } = await look(services(reviewedParts), {
        page: pageOf(4, ...texts),
        texts,
        answer: model,
      });
      if (added === null) {
        expect(changesOf(outcome)).toEqual([
          expect.stringContaining("too many parts"),
        ]);
      } else {
        expect(changesOf(outcome)).toEqual(
          added.map((n) => `Service ${String(n)}: added`),
        );
        expect("model" in outcome && outcome.model.components).toHaveLength(
          redrawn,
        );
      }
    },
  );

  /**
   * A one-sentence edit to a page of `reviewedParts` services, which the
   * redraw answers with `redrawn` parts: the services, one part for the
   * new sentence, and the rest split off services the edit didn't touch.
   * Each split is named in the words it cites, or the checks drop it.
   */
  const smallEdit = (
    reviewedParts: number,
    redrawn: number,
  ): ReturnType<typeof look> => {
    const review = services(reviewedParts);
    const texts = [...review.texts, "A fraud check reviews each order."];
    const splits = Array.from({ length: redrawn - texts.length }, (_, i) =>
      part(`c${String(texts.length + i + 1)}`, `Step ${String(i + 1)}`, [
        `s${String(i + 1)}`,
      ]),
    );
    return look(review, {
      page: pageOf(4, ...texts),
      texts,
      answer: modelOf([
        ...review.model.components,
        part(`c${String(texts.length)}`, "Fraud check", [
          `s${String(texts.length)}`,
        ]),
        ...splits,
      ]),
    });
  };

  it("compares a small edit to 14 parts when the redraw splits them into 16", async () => {
    const { outcome } = await smallEdit(14, 16);
    expect(changesOf(outcome)).toEqual(["Fraud check: added"]);
    expect("model" in outcome && outcome.model.components).toHaveLength(15);
  });

  it("still shows the too-many message when 15 parts are redrawn as 21", async () => {
    const { outcome } = await smallEdit(15, 21);
    expect(outcome).toEqual({
      message:
        "The edited page describes too many parts to compare. Redraft open threats to see the new threat model.",
    });
  });

  it("can hold 30 parts once the reviewed parts the redraw left out are kept", async () => {
    const { texts, model } = services(30);
    const { outcome } = await look(services(15), {
      page: pageOf(4, ...texts),
      texts,
      // 20 parts, 5 of them reviewed: the other 10 reviewed ones are kept.
      answer: modelOf(model.components.slice(10)),
    });
    expect(changesOf(outcome)).toHaveLength(15);
    expect("model" in outcome && outcome.model.components).toHaveLength(30);
  });

  it("doesn't count a part the redraw left out toward the cap", async () => {
    const { texts, model } = services(21);
    const { outcome } = await look(services(15), {
      page: pageOf(4, ...texts),
      texts,
      // 20 parts: Service 1 is left out, though its sentence is on the page.
      answer: modelOf(model.components.slice(1)),
    });
    expect(changesOf(outcome)).toEqual(
      [16, 17, 18, 19, 20, 21].map((n) => `Service ${String(n)}: added`),
    );
    expect("model" in outcome && outcome.model.components).toHaveLength(21);
  });

  describe("with a model drawn for one section", () => {
    const heading = (text: string): object => ({
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text }],
    });
    const texts = [
      "This page covers the whole shop.",
      "The catalog lists every product.",
      "The refunds API takes refunds.",
      "The ledger keeps every refund.",
      "The courier picks up parcels.",
    ];
    const review = {
      texts,
      model: modelOf([
        part("c1", "Refunds API", ["s3"]),
        part("c2", "Ledger", ["s4"], "store"),
      ]),
      jobVersion: "draft-v2@s3-s4",
    };
    const pageWith = (...content: object[]): PageBody => ({
      title: "Refunds",
      version: 4,
      doc: { type: "doc", content } as PageBody["doc"],
    });

    it("redraws only that section, wherever the edit moved it", async () => {
      const ledger = "The ledger keeps every refund for a year.";
      const { outcome, read } = await look(review, {
        page: pageWith(
          paragraph("This page covers the whole shop."),
          heading("Catalog"),
          paragraph("The catalog lists every product."),
          paragraph("Search reads the catalog."),
          heading("Refunds"),
          paragraph("The refunds API takes refunds."),
          paragraph(ledger),
          heading("Delivery"),
          paragraph("The courier picks up parcels."),
        ),
        texts: [
          "This page covers the whole shop.",
          "The catalog lists every product.",
          "Search reads the catalog.",
          "The refunds API takes refunds.",
          ledger,
          "The courier picks up parcels.",
        ],
        answer: modelOf([
          part("c1", "Refunds API", ["s4"]),
          part("c2", "Ledger", ["s5"], "store"),
        ]),
      });
      expect(read).toEqual(["The refunds API takes refunds.", ledger]);
      expect(changesOf(outcome)).toEqual(["Ledger: changed"]);
    });

    it("says it couldn't compare when the section is gone, with no model call", async () => {
      const { outcome } = await look(review, {
        page: pageWith(
          paragraph("This page covers the whole shop."),
          heading("Catalog"),
          paragraph("The catalog lists every product."),
          heading("Delivery"),
          paragraph("The courier picks up parcels."),
        ),
        texts: [
          "This page covers the whole shop.",
          "The catalog lists every product.",
          "The courier picks up parcels.",
        ],
        answer: modelOf([]),
      });
      expect(changesOf(outcome)).toEqual([
        expect.stringContaining("couldn't compare"),
      ]);
      expect(extractWithAi).not.toHaveBeenCalled();
    });
  });

  const ssoTexts = [
    "Staff sign in through Okta.",
    "Okta sends the directory groups to the portal.",
    "A local admin account with a break-glass password stays in the vault.",
    "The portal writes each sign-in to the audit log.",
  ];
  const sso = {
    texts: ssoTexts,
    model: modelOf(
      [
        part("c1", "Staff", ["s1"], "external"),
        part("c2", "Okta", ["s1", "s2"], "external"),
        part("c3", "Directory groups", ["s2"], "store"),
        part("c4", "Local admin break-glass account", ["s3"], "external"),
        part("c5", "Portal", ["s2", "s4"]),
        part("c6", "Audit log", ["s4"], "store"),
      ],
      [
        flow("f1", "c1", "c2", "sign-in", ["s1"]),
        flow("f2", "c2", "c5", "directory groups", ["s2"]),
        flow("f3", "c5", "c6", "sign-in record", ["s4"]),
      ],
    ),
  };
  // The same system in other words and another order, citing the same
  // sentences; `sN` follows the edited page.
  const reworded = modelOf(
    [
      part("c1", "Audit log", ["s4"], "store"),
      part("c2", "SSO portal", ["s4", "s2"]),
      part("c3", "Directory groups (dockyard- prefix)", ["s2"], "store"),
      part("c4", "Local admin account", ["s3"], "external"),
      part("c5", "Okta", ["s2", "s1"], "external"),
      part("c6", "Staff", ["s1"], "external"),
    ],
    [
      flow("f1", "c6", "c5", "staff credentials", ["s1"]),
      flow("f2", "c5", "c2", "group list", ["s2"]),
      flow("f3", "c2", "c1", "audit entry", ["s4"]),
    ],
  );

  it("lists no changes when the redraw renames parts but cites the same sentences", async () => {
    const texts = [...ssoTexts, "Ask the platform team for help."];
    const { outcome } = await look(sso, {
      page: pageOf(4, ...texts),
      texts,
      answer: reworded,
    });
    expect(changesOf(outcome)).toEqual([]);
    // The reviewed names stay, so each threat keeps its part.
    expect(
      "model" in outcome &&
        outcome.model.components.map(({ name }) => name).sort(),
    ).toEqual(sso.model.components.map(({ name }) => name).sort());
  });

  it("lists only the parts and flows that cite the one edited sentence", async () => {
    const texts = ssoTexts.map((text, i) =>
      i === 3
        ? "The portal writes each failed sign-in to the audit log."
        : text,
    );
    const { outcome } = await look(sso, {
      page: pageOf(4, ...texts),
      texts,
      answer: reworded,
    });
    expect(changesOf(outcome)).toEqual([
      "Audit log: changed",
      "Portal: changed",
      "Portal to Audit log: changed",
    ]);
  });

  it("gives the redraw the reviewed names to reuse", async () => {
    await look(sso, {
      page: pageOf(4, ...ssoTexts, "New."),
      texts: [...ssoTexts, "New."],
      answer: reworded,
    });
    expect(vi.mocked(extractWithAi).mock.calls[0]?.[2]?.partNames).toEqual(
      sso.model.components.map(({ name }) => name),
    );
  });
});

describe("onPageDeleted", () => {
  it("deletes the page's stored threat model", async () => {
    await onPageDeleted({
      eventType: "avi:confluence:deleted:page",
      content: { id: "524289", type: "page" },
    });
    expect(deletePageData).toHaveBeenCalledWith("524289");
  });

  it("ignores an event without a page id", async () => {
    await onPageDeleted({ content: { type: "page" } });
    expect(deletePageData).not.toHaveBeenCalled();
  });
});
