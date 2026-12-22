// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewedThreat, Sentence } from "../src/api/types";
import type { ReadyView } from "../static/map/src/App";
import { PageView, SeverityTag, tagWord } from "../static/map/src/PageView";
import { Review } from "../static/map/src/Review";

// The bridge needs the Forge host. The page view never calls it; the
// review's resolver calls never answer here.
vi.mock("@forge/bridge", () => ({
  router: {},
  view: { close: (): Promise<void> => Promise.resolve() },
  requestTeamworkGraph: (): Promise<never> => new Promise(() => undefined),
  makeInvoke: (): (() => Promise<never>) => (): Promise<never> =>
    new Promise(() => undefined),
}));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// Severity tags PR 1: the gutter names each sentence's worst severity in
// a lozenge, with no number. Hovering or focusing the tag or its +N shows
// the sentence's list; a click on +N pins it open.

const threat = (
  id: string,
  title: string,
  severity: ReviewedThreat["severity"],
  sid: string,
  status: ReviewedThreat["review"]["status"] = "draft",
): ReviewedThreat => ({
  id,
  part: "Login",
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
  quotes: [],
  review: {
    status,
    dismissReason: status === "dismissed" ? "duplicate" : null,
    reviewedBy: null,
    reviewedAt: null,
  },
  current: true,
  story: null,
});

// s1 has two threats, s2 one.
const spoofed = threat("t1", "Spoofed login token", "High", "s1");
const logs = threat("t3", "Logs keep card numbers", "Critical", "s2");
const threats = [
  spoofed,
  threat("t2", "Session never expires", "Low", "s1", "dismissed"),
  logs,
];
const byId = new Map(threats.map((t) => [t.id, t]));
const sentences: Sentence[] = [
  { sid: "s1", text: "Users sign in with a token." },
  { sid: "s2", text: "Payments are logged." },
];

/** The page view with the review's list and peek state, as Review holds it. */
function PageViewHost({
  onPick,
}: {
  onPick: (id: string) => void;
}): ReactElement {
  const [listSid, setListSid] = useState<string | null>(null);
  const [peekSid, setPeekSid] = useState<string | null>(null);
  return (
    <>
      <button type="button" className="outside">
        Outside
      </button>
      <PageView
        rows={[
          { kind: "paragraph", sids: ["s1"] },
          { kind: "paragraph", sids: ["s2"] },
        ]}
        sentences={sentences}
        pins={[["t1", "t2"], ["t3"]]}
        unplaced={[]}
        threatOf={byId}
        anchorOf={new Map(threats.map((t) => [t.id, t.source[0] ?? ""]))}
        citedBy={
          new Map([
            ["s1", spoofed],
            ["s2", logs],
          ])
        }
        picked={logs}
        pickedSids={new Set(["s2"])}
        onPick={onPick}
        listSid={listSid}
        onList={setListSid}
        peekSid={peekSid}
        onPeek={setPeekSid}
      />
    </>
  );
}

let root: Root;
let host: HTMLDivElement;
let onPick: ReturnType<typeof vi.fn<(id: string) => void>>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  onPick = vi.fn<(id: string) => void>();
  act(() => {
    root.render(<PageViewHost onPick={onPick} />);
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

const tags = (): HTMLButtonElement[] => [
  ...host.querySelectorAll<HTMLButtonElement>(".gutter-tag"),
];
const more = (): HTMLButtonElement | null =>
  host.querySelector<HTMLButtonElement>(".gutter-more");
const list = (): HTMLElement | null =>
  host.querySelector<HTMLElement>(".count-list");
const rows = (): string[] =>
  [...host.querySelectorAll(".count-entry")].map((row) =>
    row.textContent.trim(),
  );

const focus = (element: HTMLElement | null | undefined): void => {
  act(() => {
    element?.focus();
  });
};
const hover = (element: Element | null | undefined, type: string): void => {
  act(() => {
    // React listens for mouseover and mouseout to make enter and leave.
    element?.dispatchEvent(new MouseEvent(type, { bubbles: true }));
  });
};
const click = (element: HTMLElement | null | undefined): void => {
  act(() => {
    element?.click();
  });
};

describe("the gutter's severity tags", () => {
  it("name the worst severity in a lozenge, with no number", () => {
    expect(tags().map((tag) => tag.textContent)).toEqual(["HIGH", "CRITICAL"]);
    // Only +N carries a digit, and it is a count, not an id.
    for (const tag of tags()) {
      expect(tag.textContent).not.toMatch(/\d/);
    }
    expect(more()?.textContent).toBe("+1");
    expect(tagWord("Medium")).toBe("MEDIUM");
  });

  it("ring only the picked threat's sentence", () => {
    const [first, second] = tags();
    expect(first?.querySelector(".sev-tag.picked")).toBeNull();
    expect(second?.querySelector(".sev-tag.picked")).not.toBeNull();
  });

  it("show the list on focus, keep focus on the tag, and hide it on blur", () => {
    const [first] = tags();
    expect(list()).toBeNull();
    focus(first);
    expect(document.activeElement).toBe(first);
    expect(rows()).toEqual([
      "HIGHSpoofed login token",
      "LOWSession never expires",
    ]);
    expect(more()?.getAttribute("aria-expanded")).toBe("true");
    // Focus moving to the +N stays in the group, so the list stays.
    focus(more());
    expect(list()).not.toBeNull();
    focus(host.querySelector<HTMLElement>(".outside"));
    expect(list()).toBeNull();
    expect(more()?.getAttribute("aria-expanded")).toBe("false");
  });

  it("show the list on hover and hide it when the mouse leaves", () => {
    const [first] = tags();
    hover(first, "mouseover");
    expect(list()).not.toBeNull();
    // Onto the list: still inside the group.
    hover(list(), "mouseover");
    expect(list()).not.toBeNull();
    hover(first?.closest(".gutter-group"), "mouseout");
    expect(list()).toBeNull();
  });

  it("show a one-row list for a sentence with one threat, with no +N", () => {
    const [, second] = tags();
    focus(second);
    expect(rows()).toEqual(["CRITICALLogs keep card numbers"]);
    expect(
      second?.closest(".gutter-group")?.querySelector(".gutter-more"),
    ).toBeNull();
  });

  it("pick the worst threat on a click, as before", () => {
    click(tags()[0]);
    expect(onPick.mock.calls).toEqual([["t1"]]);
  });

  it("pin the list open on a click on +N, through blur and mouse leave", () => {
    hover(more(), "mouseover");
    click(more());
    hover(more()?.closest(".gutter-group"), "mouseout");
    focus(host.querySelector<HTMLElement>(".outside"));
    expect(list()).not.toBeNull();
    // A row picks its threat and closes the list.
    click(host.querySelectorAll<HTMLElement>(".count-entry")[1]);
    expect(onPick.mock.calls).toEqual([["t2"]]);
    expect(list()).toBeNull();
  });

  it("close a pinned list on a second click on +N", () => {
    click(more());
    expect(list()).not.toBeNull();
    click(more());
    expect(list()).toBeNull();
  });
});

const press = (
  key: string,
  target: Element | null = document.activeElement,
): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    (target ?? document.body).dispatchEvent(event);
  });
  return event;
};
const entries = (): HTMLButtonElement[] => [
  ...host.querySelectorAll<HTMLButtonElement>(".count-entry"),
];

// Severity follow-up 2: Esc on a list shown by hover or focus hides it and
// keeps focus on the tag; a row click keeps focus on the picked sentence's
// tag. Before, the focused row went away with the list and focus fell to
// the page body.
describe("Esc and row clicks on a gutter tag's hover or focus list", () => {
  it("Esc on the focused tag hides the list and keeps focus on the tag", () => {
    const [first] = tags();
    focus(first);
    expect(list()).not.toBeNull();
    const event = press("Escape");
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(first);
    expect(event.defaultPrevented).toBe(true);
  });

  it("Esc on a row hides the list and puts focus back on the tag", () => {
    const [first] = tags();
    focus(first);
    focus(entries()[1]);
    expect(list()).not.toBeNull();
    press("Escape");
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(first);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("Esc on the +N hides the list and leaves focus on the +N", () => {
    focus(more());
    expect(list()).not.toBeNull();
    press("Escape");
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(more());
    expect(more()?.getAttribute("aria-expanded")).toBe("false");
  });

  it("show the list again on a new hover or focus after Esc", () => {
    const [first] = tags();
    focus(first);
    press("Escape");
    expect(list()).toBeNull();
    hover(first, "mouseover");
    expect(list()).not.toBeNull();
    press("Escape");
    expect(list()).toBeNull();
    focus(host.querySelector<HTMLElement>(".outside"));
    focus(first);
    expect(list()).not.toBeNull();
  });

  it("a row click picks its threat, hides the list and focuses the tag", () => {
    const [first] = tags();
    focus(first);
    focus(entries()[1]);
    click(entries()[1]);
    expect(onPick.mock.calls).toEqual([["t2"]]);
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(first);
  });

  it("leaves other keys and a list-less Esc alone", () => {
    const [first] = tags();
    focus(first);
    expect(press("j").defaultPrevented).toBe(false);
    expect(list()).not.toBeNull();
    press("Escape");
    // No list now: Esc is the review's, or the modal's, again.
    expect(press("Escape").defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(first);
  });
});

describe("the severity tag's styles", () => {
  const css = readFileSync(
    join(import.meta.dirname, "../static/map/src/styles.css"),
    "utf8",
  ).replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (selector: string): string => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return (
      new RegExp(`(?:^|[{}])\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ??
      ""
    );
  };

  it("fills critical bold and the rest subtle, in design tokens", () => {
    expect(rule(".sev-tag-critical")).toContain(
      "background: var(--ds-background-danger-bold",
    );
    expect(rule(".sev-tag-critical")).toContain("color: var(--ds-text-inverse");
    expect(rule(".sev-tag-high")).toContain(
      "background: var(--ds-background-danger,",
    );
    expect(rule(".sev-tag-medium")).toContain(
      "background: var(--ds-background-warning,",
    );
    expect(rule(".sev-tag-low")).toContain(
      "background: var(--ds-background-neutral,",
    );
    for (const level of ["critical", "high", "medium", "low"]) {
      const declarations = rule(`.sev-tag-${level}`);
      for (const [, value = ""] of declarations.matchAll(/:\s*([^;]+);/g)) {
        expect(value).toMatch(/^var\(--ds-/);
      }
    }
  });

  it("rings the picked sentence's tag 2px in the focused border token", () => {
    expect(rule(".sev-tag.picked")).toMatch(
      /box-shadow:\s*0 0 0 2px var\(--ds-border-focused/,
    );
  });

  it("never wraps a tag's word, and lets +N wrap under it at 500 wide", () => {
    expect(rule(".sev-tag")).toContain("white-space: nowrap;");
    const narrow = css.slice(css.indexOf("@media (max-width: 760px)"));
    expect(narrow).toMatch(
      /\.page-row\s*\{[^}]*grid-template-columns:\s*72px minmax\(0, 1fr\);/,
    );
    expect(narrow).toMatch(/\.gutter-group\s*\{[^}]*flex-wrap:\s*wrap;/);
  });

  it("keeps a lozenge in each list row, with no pin glyph", () => {
    expect(renderTag(<SeverityTag severity="Low" />)).toBe(
      '<span class="sev-tag sev-tag-low" aria-hidden="true">LOW</span>',
    );
  });
});

// Replaces a test that only read Review.tsx's source: the whole review is
// drawn here, so its own Esc runs as in the modal.
describe("Esc in the review", () => {
  // Each threat quotes its sentence, so it anchors there, and all are
  // drafts, so s1 shows two threats and a +N.
  const textOf = new Map(sentences.map(({ sid, text }) => [sid, text]));
  const view: ReadyView = {
    kind: "ready",
    state: {
      draft: {
        pageTitle: "Login",
        pageVersion: 1,
        notes: [],
        threats: threats.map((one) => ({
          ...one,
          quotes: one.source.map((sid) => textOf.get(sid) ?? ""),
          review: { ...one.review, status: "draft", dismissReason: null },
        })),
      },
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
  };
  const actions = {
    onDraft: vi.fn(),
    onReview: vi.fn(),
    onEdit: vi.fn(),
    onAdd: vi.fn(),
    onSetTarget: vi.fn(),
    onCreateStories: vi.fn(),
    onRecordReview: vi.fn(),
    onPickSection: vi.fn(),
    onCheckChanged: vi.fn(),
    onDraftAnyway: vi.fn(),
    onOpenReview: vi.fn(),
  };
  let reviewHost: HTMLDivElement;
  let reviewRoot: Root;
  beforeEach(() => {
    // jsdom has neither; the review asks both when it picks a threat.
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          matches: false,
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    Element.prototype.scrollIntoView = (): void => undefined;
    reviewHost = document.createElement("div");
    document.body.append(reviewHost);
    reviewRoot = createRoot(reviewHost);
    act(() => {
      reviewRoot.render(
        <Review
          view={view}
          siteUrl={null}
          start={{ threatId: "t3" }}
          {...actions}
        />,
      );
    });
  });
  afterEach(() => {
    act(() => {
      reviewRoot.unmount();
    });
    reviewHost.remove();
    vi.unstubAllGlobals();
  });
  const inReview = {
    tag: (): HTMLButtonElement | null =>
      reviewHost.querySelector<HTMLButtonElement>(".page-view .gutter-tag"),
    more: (): HTMLButtonElement | null =>
      reviewHost.querySelector<HTMLButtonElement>(".page-view .gutter-more"),
    list: (): HTMLElement | null =>
      reviewHost.querySelector<HTMLElement>(".page-view .count-list"),
    row: (): HTMLButtonElement | null =>
      reviewHost.querySelector<HTMLButtonElement>(".page-view .count-entry"),
  };

  it("hides a focus list and keeps focus on the tag, from a row too", () => {
    const tag = inReview.tag();
    focus(tag);
    expect(inReview.list()).not.toBeNull();
    focus(inReview.row());
    press("Escape");
    expect(inReview.list()).toBeNull();
    expect(document.activeElement).toBe(tag);
  });

  it("hides a hover list while focus is elsewhere, and leaves focus be", () => {
    act(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });
    hover(inReview.tag(), "mouseover");
    expect(inReview.list()).not.toBeNull();
    const event = press("Escape", document.body);
    expect(event.defaultPrevented).toBe(true);
    expect(inReview.list()).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it("hides a pinned list and puts focus on its +N, as before", () => {
    click(inReview.more());
    focus(inReview.row());
    press("Escape");
    expect(inReview.list()).toBeNull();
    expect(document.activeElement).toBe(inReview.more());
  });

  it("leaves Esc to the modal when no list is open", () => {
    expect(inReview.list()).toBeNull();
    expect(press("Escape", document.body).defaultPrevented).toBe(false);
  });
});

function renderTag(element: ReactElement): string {
  const box = document.createElement("div");
  const tagRoot = createRoot(box);
  act(() => {
    tagRoot.render(element);
  });
  const html = box.innerHTML;
  act(() => {
    tagRoot.unmount();
  });
  return html;
}
