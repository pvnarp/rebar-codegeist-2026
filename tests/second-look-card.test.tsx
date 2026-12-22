import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { secondLookStatusOf, stateOf } from "../src/api/macro-context";
import type { MacroState, SecondLookStatus } from "../src/api/types";
import { textHash } from "../src/draft/text-hash";
import type { SavedSystemModel } from "../src/extract/model";
import { loadAiPass } from "../src/store/ai-jobs";
import { loadDraft as loadSaved, loadSentences } from "../src/store/drafts";
import { loadDrift, type Drift } from "../src/store/drift";
import { loadTarget } from "../src/store/jira";
import { loadSystemModel } from "../src/store/system-model";
import { SCENARIOS } from "../scripts/screenshots/fixtures";
import type { ReadyView } from "../static/map/src/App";
import { SummaryCard } from "../static/map/src/SummaryCard";

vi.mock("@forge/bridge", () => ({
  router: {},
  makeInvoke: (): (() => Promise<never>) => () => new Promise(() => undefined),
}));
vi.mock("../src/store/drafts", () => ({
  loadDraft: vi.fn(),
  loadSentences: vi.fn(),
}));
vi.mock("../src/store/ai-jobs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/store/ai-jobs")>()),
  loadAiPass: vi.fn(),
}));
vi.mock("../src/store/drift", () => ({ loadDrift: vi.fn() }));
vi.mock("../src/store/jira", () => ({ loadTarget: vi.fn() }));
vi.mock("../src/store/system-model", () => ({ loadSystemModel: vi.fn() }));

const BASE = "b".repeat(64);

/** A saved look for the shown model, last touched at 10:00 UTC. */
const look = (
  status: Drift["status"],
  message: string | null = null,
): Drift => ({
  status,
  pageVersion: 7,
  textHash: "e".repeat(64),
  baseHash: BASE,
  changes: [],
  removedQuotes: [],
  model: null,
  message,
  updatedAt: "2026-12-14T10:00:00.000Z",
});

const at = (time: string): Date => new Date(`2026-12-14T${time}Z`);

const TOO_MANY =
  "The edited page describes too many parts to compare. Redraft open threats to see the new threat model.";
const STALE =
  "Rebar's comparison of the edited page stopped. Redraft open threats to see the new threat model.";
const COMPARING = "Rebar is comparing the edited page with its threat model.";

describe("where a second look that isn't ready stands", () => {
  it.each(["queued", "running"] as const)("reads %s as comparing", (status) => {
    expect(secondLookStatusOf(look(status), BASE, at("10:05:00"))).toEqual({
      status: "comparing",
    });
  });

  it("reads a failed look as its saved message", () => {
    expect(
      secondLookStatusOf(
        look("failed", "The AI pass failed."),
        BASE,
        at("10:05:00"),
      ),
    ).toEqual({ status: "failed", message: "The AI pass failed." });
  });

  it("reads a look with too many parts as its saved message", () => {
    expect(
      secondLookStatusOf(look("failed", TOO_MANY), BASE, at("10:05:00")),
    ).toEqual({ status: "failed", message: TOO_MANY });
  });

  it.each(["queued", "running"] as const)(
    "reads a look %s for 15 minutes as failed",
    (status) => {
      expect(secondLookStatusOf(look(status), BASE, at("10:15:00"))).toEqual({
        status: "failed",
        message: STALE,
      });
      expect(secondLookStatusOf(look(status), BASE, at("10:14:59"))).toEqual({
        status: "comparing",
      });
    },
  );

  it("leaves a ready look to the banner", () => {
    expect(secondLookStatusOf(look("ready"), BASE, at("10:05:00"))).toBeNull();
  });

  it("ignores a look for another model", () => {
    expect(
      secondLookStatusOf(look("running"), "c".repeat(64), at("10:05:00")),
    ).toBeNull();
    expect(
      secondLookStatusOf(look("running"), null, at("10:05:00")),
    ).toBeNull();
  });
});

describe("the macro state", () => {
  const sentences = [{ sid: "s1", text: "The partner sends a webhook." }];
  const hash = textHash({ pageTitle: "Design", sentences });
  const model: SavedSystemModel = {
    status: "ready",
    textHash: hash,
    message: null,
    model: { components: [], flows: [], boundaries: [], assumptions: [] },
  };
  const call = {
    type: "page" as const,
    id: "524289",
    accountId: "acct-1",
    access: { canEdit: true },
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(loadSaved).mockResolvedValue({
      pageTitle: "Design",
      pageVersion: 6,
      threats: [],
      notes: [],
    });
    vi.mocked(loadSentences).mockResolvedValue(sentences);
    vi.mocked(loadSystemModel).mockResolvedValue(model);
    vi.mocked(loadAiPass).mockResolvedValue(null);
    vi.mocked(loadTarget).mockResolvedValue(null);
  });

  it("passes a running look to the macro", async () => {
    vi.mocked(loadDrift).mockResolvedValue({
      ...look("running"),
      baseHash: hash,
    });
    const response = await stateOf(call, at("10:05:00"));
    expect(response.ok && response.state.secondLookStatus).toEqual({
      status: "comparing",
    });
    expect(response.ok && response.state.secondLook).toBeNull();
  });

  it("keeps the ready path: secondLook set, no status", async () => {
    vi.mocked(loadDrift).mockResolvedValue({
      ...look("ready"),
      baseHash: hash,
    });
    const response = await stateOf(call, at("10:05:00"));
    expect(response.ok && response.state.secondLook).toEqual({
      pageVersion: 7,
      changes: [],
      removedQuotes: [],
    });
    expect(response.ok && "secondLookStatus" in response.state).toBe(false);
  });
});

/** The drafted refunds page the screenshot harness shows on the card. */
const done = (
  SCENARIOS.find(({ name }) => name === "live-fix-card-light")?.responses
    .loadDraft as { state: MacroState }
).state;

const noop = (): void => undefined;

const render = (state: MacroState): string => {
  const view: ReadyView = {
    kind: "ready",
    state,
    busy: false,
    message: null,
    notice: null,
    notDesign: false,
    refused: null,
  };
  return renderToStaticMarkup(
    <SummaryCard
      view={view}
      siteUrl={null}
      onDraft={noop}
      onReview={noop}
      onEdit={noop}
      onAdd={noop}
      onSetTarget={noop}
      onCreateStories={noop}
      onRecordReview={noop}
      onPickSection={noop}
      onCheckChanged={noop}
      onDraftAnyway={noop}
      onOpenReview={noop}
    />,
  );
};

const withStatus = (status: SecondLookStatus): MacroState => ({
  ...done,
  secondLook: null,
  secondLookStatus: status,
});

describe("the card's second look line", () => {
  it("says Rebar is comparing while queued or running", () => {
    const html = render(withStatus({ status: "comparing" }));
    expect(html).toContain(COMPARING);
    expect(html.match(/class="[^"]*second-look-line/g)).toHaveLength(1);
  });

  it("shows the saved message of a failed look", () => {
    const html = render(
      withStatus({ status: "failed", message: "The AI pass failed." }),
    );
    expect(html).toContain("The AI pass failed.");
    expect(html).not.toContain(COMPARING);
  });

  it("shows the too many parts message", () => {
    const html = render(withStatus({ status: "failed", message: TOO_MANY }));
    expect(html).toContain(TOO_MANY);
  });

  it("shows a stale look as failed", () => {
    const status = secondLookStatusOf(look("running"), BASE, at("11:00:00"));
    if (status === null) {
      throw new Error("A stale look should have a status");
    }
    const html = render(withStatus(status));
    expect(html).toContain(STALE.replaceAll("'", "&#x27;"));
    expect(html).not.toContain(COMPARING);
  });

  it("keeps the ready banner and shows no line beside it", () => {
    const html = render({
      ...done,
      secondLook: {
        pageVersion: 7,
        changes: [
          { change: "added", kind: "component", name: "Fraud check", ends: [] },
        ],
        removedQuotes: [],
      },
    });
    expect(html).toContain("1 part changed since review: Fraud check (new).");
    expect(html).not.toContain("second-look-line");
  });

  it("names all 20 parts of the largest comparison", () => {
    const names = Array.from({ length: 20 }, (_, i) => `Part ${String(i + 1)}`);
    const html = render({
      ...done,
      secondLook: {
        pageVersion: 7,
        changes: names.map((name) => ({
          change: "changed",
          kind: "component",
          name,
          ends: [],
        })),
        removedQuotes: [],
      },
    });
    expect(html).toContain(
      `20 parts changed since review: ${names.map((name) => `${name} (changed)`).join(", ")}.`,
    );
  });
});
