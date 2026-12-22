// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewedThreat, Sentence } from "../src/api/types";
import { adfToBlocks, type AdfNode } from "../src/page/adf-text";
import { toSentences } from "../src/page/sentences";
import type { ReadyView } from "../static/map/src/App";
import { pageOrder } from "../static/map/src/review-model";
import { SummaryCard } from "../static/map/src/SummaryCard";

// The bridge needs the Forge host; the card's section read never answers
// here.
vi.mock("@forge/bridge", () => ({
  router: {},
  makeInvoke: (): (() => Promise<never>) => (): Promise<never> =>
    new Promise(() => undefined),
}));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// On the SSO sample the card said Fix this first on a Critical
// threat, but its Review button opened on a Medium one, the first in page
// order. The button now opens on the card's own pick.

const sentences: Sentence[] = toSentences(
  adfToBlocks(
    JSON.parse(
      readFileSync(
        join(import.meta.dirname, "../docs/evidence/sample-sso.adf.json"),
        "utf8",
      ),
    ) as AdfNode,
  ),
);
const textOf = new Map(sentences.map(({ sid, text }) => [sid, text]));

const threat = (
  id: string,
  title: string,
  severity: ReviewedThreat["severity"],
  sid: string,
  status: ReviewedThreat["review"]["status"] = "draft",
): ReviewedThreat => ({
  id,
  part: "Sign-in",
  stride: "S",
  title,
  attackStory: [],
  likelihood: { level: "medium", why: "" },
  impact: { level: "high", why: "" },
  severity,
  source: [sid],
  mitigation: "",
  acceptanceCriteria: [],
  origin: "ai",
  quotes: [textOf.get(sid) ?? ""],
  review: {
    status,
    dismissReason: status === "dismissed" ? "duplicate" : null,
    reviewedBy: null,
    reviewedAt: null,
  },
  current: true,
  story: null,
});

// The live SSO draft: two Medium threats come before the Critical one on
// the page (s20 and s21, then s24), and the rule pack's Medium is later.
const ssoThreats = [
  threat("state", "Fixed state value allows sign-in forgery", "Medium", "s20"),
  threat("redirect", "Open redirect after sign-in", "Medium", "s21"),
  threat(
    "link",
    "First sign-in links on an unverified email",
    "Critical",
    "s24",
  ),
  threat("audit", "Admin changes leave no record", "Medium", "s33"),
];

const viewOf = (threats: ReviewedThreat[]): ReadyView => ({
  kind: "ready",
  state: {
    draft: { pageTitle: "Dockyard SSO", pageVersion: 1, notes: [], threats },
    sentences,
    ai: null,
    model: null,
    secondLook: null,
    jira: null,
    canEdit: true,
  },
  busy: false,
  message: null,
  notice: null,
  notDesign: false,
  refused: null,
});

const noop = (): void => undefined;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

const clickReview = (threats: ReviewedThreat[]): ReturnType<typeof vi.fn> => {
  const onOpenReview = vi.fn();
  act(() => {
    root.render(
      <SummaryCard
        view={viewOf(threats)}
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
        onOpenReview={onOpenReview}
      />,
    );
  });
  const button = host.querySelector<HTMLButtonElement>("button.primary.cta");
  if (button === null) {
    throw new Error("The card has no Review button");
  }
  act(() => {
    button.click();
  });
  return onOpenReview;
};

describe("the card's Review button", () => {
  it("opens on the Critical threat the card says to fix first, not the first in page order", () => {
    const anchorOf = new Map(
      ssoThreats.map(({ id, source }) => [id, source[0] ?? ""]),
    );
    // The case as it was: page order starts on a Medium threat.
    expect(pageOrder(ssoThreats, anchorOf)[0]?.id).toBe("state");
    expect(host.textContent).toBe("");

    const onOpenReview = clickReview(ssoThreats);
    expect(host.textContent).toContain("Review 4 threats");
    expect(host.textContent).toContain(
      "First sign-in links on an unverified email",
    );
    expect(onOpenReview).toHaveBeenCalledTimes(1);
    expect(onOpenReview).toHaveBeenCalledWith({ threatId: "link" });
  });

  it("opens with no threat when every threat has a decision", () => {
    const decided = ssoThreats.map((one) =>
      threat(one.id, one.title, one.severity, one.source[0] ?? "", "accepted"),
    );
    const onOpenReview = clickReview(decided);
    expect(host.textContent).toContain("Open review");
    expect(onOpenReview).toHaveBeenCalledTimes(1);
    expect(onOpenReview).toHaveBeenCalledWith();
  });
});
