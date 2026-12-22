// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewedThreat, Sentence } from "../src/api/types";
import type { ReadyView } from "../static/map/src/App";
import { orderListKey } from "../static/map/src/keys";
import { Review } from "../static/map/src/Review";

// The bridge needs the Forge host; the review's resolver calls never
// answer here.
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

// Review view item 1: the panel's "2 of 3" is a button that opens every
// shown threat in review order. Picking a row opens that threat and
// scrolls its page row into view.

const sentences: Sentence[] = [
  { sid: "s1", text: "Users sign in with a token." },
  { sid: "s2", text: "Payments are logged." },
  { sid: "s3", text: "Sessions last a week." },
  { sid: "s4", text: "The debug page is on." },
];
const textOf = new Map(sentences.map(({ sid, text }) => [sid, text]));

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

// One threat per sentence, in page order. The dismissed one is hidden by
// the default Show filter, so the review steps through three.
const threats = [
  threat("t1", "Spoofed login token", "High", "s1"),
  threat("t2", "Logs keep card numbers", "Critical", "s2"),
  threat("t3", "Session never expires", "Medium", "s3", "dismissed"),
  threat("t4", "Debug page is public", "Low", "s4"),
];

const view: ReadyView = {
  kind: "ready",
  state: {
    draft: { pageTitle: "Login", pageVersion: 1, notes: [], threats },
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

let host: HTMLDivElement;
let root: Root;
/** Each element scrollIntoView or scrollTo was called on, with its options. */
let intoView: { element: Element; options: unknown }[];
let scrolledTo: { element: Element; options: unknown }[];

function mount(narrow: boolean): void {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: narrow && query.includes("max-width"),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
  intoView = [];
  scrolledTo = [];
  Element.prototype.scrollIntoView = function (
    this: Element,
    options?: unknown,
  ): void {
    intoView.push({ element: this, options });
  };
  Element.prototype.scrollTo = function (
    this: Element,
    options?: unknown,
  ): void {
    scrolledTo.push({ element: this, options });
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root.render(
      <Review
        view={view}
        siteUrl={null}
        start={{ threatId: "t2" }}
        {...actions}
      />,
    );
  });
  // Opening at t2 scrolled to its sentence; only later scrolls count.
  intoView = [];
  scrolledTo = [];
}

afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const button = (): HTMLButtonElement | null =>
  host.querySelector<HTMLButtonElement>(".detail-nav .order-button");
const list = (): HTMLElement | null =>
  host.querySelector<HTMLElement>('[role="listbox"]');
const options = (): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>('[role="option"]'),
];
const title = (): string =>
  host.querySelector("#detail-title")?.textContent ?? "";

const click = (element: HTMLElement | null | undefined): void => {
  act(() => {
    element?.click();
  });
};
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

describe("the panel's position button", () => {
  beforeEach(() => {
    mount(false);
  });

  it("is a button that names where the threat is and what it opens", () => {
    const position = button();
    expect(position).not.toBeNull();
    expect(position?.textContent).toContain("2 of 3");
    expect(position?.getAttribute("aria-label")).toBe(
      "Threat 2 of 3, open the list",
    );
    expect(position?.getAttribute("aria-haspopup")).toBe("listbox");
    expect(position?.getAttribute("aria-expanded")).toBe("false");
    expect(list()).toBeNull();
  });

  it("opens every shown threat in review order, the current one marked", () => {
    click(button());
    expect(button()?.getAttribute("aria-expanded")).toBe("true");
    expect(button()?.getAttribute("aria-controls")).toBe(list()?.id);
    expect(list()?.getAttribute("aria-label")).toBe("Threats in review order");
    // The dismissed threat is hidden by the Show filter, as for j and k.
    expect(options().map((row) => row.textContent)).toEqual([
      "HIGHSpoofed login token",
      "CRITICALLogs keep card numbers",
      "LOWDebug page is public",
    ]);
    expect(options().map((row) => row.getAttribute("aria-label"))).toEqual([
      "High threat: Spoofed login token",
      "Critical threat: Logs keep card numbers",
      "Low threat: Debug page is public",
    ]);
    expect(options().map((row) => row.getAttribute("aria-selected"))).toEqual([
      "false",
      "true",
      "false",
    ]);
    // Focus goes to the current threat's row.
    expect(document.activeElement).toBe(options()[1]);
  });

  it("lists the same threats the next button steps through", () => {
    click(button());
    const listed = options().map((row) => row.getAttribute("aria-label"));
    click(button());
    // Back to the first, then next to the end, which stops there.
    click(
      host.querySelector<HTMLButtonElement>('[aria-label="Previous threat"]'),
    );
    const stepped = [title()];
    for (let i = 0; i < 3; i += 1) {
      click(
        host.querySelector<HTMLButtonElement>('[aria-label="Next threat"]'),
      );
      stepped.push(title());
    }
    expect(stepped).toEqual([
      "Spoofed login token",
      "Logs keep card numbers",
      "Debug page is public",
      "Debug page is public",
    ]);
    expect(listed).toEqual([
      "High threat: Spoofed login token",
      "Critical threat: Logs keep card numbers",
      "Low threat: Debug page is public",
    ]);
  });

  it("closes again on a second press", () => {
    click(button());
    click(button());
    expect(list()).toBeNull();
    expect(button()?.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("keys in the list", () => {
  beforeEach(() => {
    mount(false);
    click(button());
    expect(options()).toHaveLength(3);
    expect(document.activeElement).toBe(options()[1]);
  });

  it("move with the arrows, Home and End, without stepping the threat", () => {
    press("ArrowDown");
    expect(document.activeElement).toBe(options()[2]);
    press("ArrowDown");
    expect(document.activeElement).toBe(options()[2]);
    press("ArrowUp");
    press("ArrowUp");
    expect(document.activeElement).toBe(options()[0]);
    press("End");
    expect(document.activeElement).toBe(options()[2]);
    press("Home");
    expect(document.activeElement).toBe(options()[0]);
    expect(title()).toBe("Logs keep card numbers");
    expect(list()).not.toBeNull();
  });

  it("pick the focused row with Enter, close the list and focus the button", () => {
    press("ArrowDown");
    press("Enter");
    expect(title()).toBe("Debug page is public");
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(button());
    expect(button()?.getAttribute("aria-label")).toBe(
      "Threat 3 of 3, open the list",
    );
  });

  it("pick with Space too", () => {
    press("ArrowUp");
    press(" ");
    expect(title()).toBe("Spoofed login token");
    expect(list()).toBeNull();
  });

  it("close only the list on Esc and put focus back on the button", () => {
    press("ArrowDown");
    const event = press("Escape");
    expect(event.defaultPrevented).toBe(true);
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(button());
    expect(title()).toBe("Logs keep card numbers");
    // With no list open, Esc is left to the modal, which closes the review.
    expect(press("Escape").defaultPrevented).toBe(false);
  });

  it("keep j, k, a and d from acting behind the list", () => {
    press("j");
    press("k");
    expect(title()).toBe("Logs keep card numbers");
    press("a");
    expect(actions.onReview).not.toHaveBeenCalled();
    press("d");
    expect(host.textContent).not.toContain("Why dismiss it?");
    expect(list()).not.toBeNull();
    // Closed, the keys work again.
    press("Escape");
    press("j", document.body);
    expect(title()).toBe("Debug page is public");
  });

  it("closes on a press outside the list", () => {
    act(() => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(list()).toBeNull();
  });
});

/**
 * A mouse press as a browser makes it: pointerdown, then mousedown, whose
 * default (unless prevented) moves focus to the nearest focusable element
 * under the press, or drops it to the body when there is none, then
 * pointerup, mouseup and click. jsdom runs none of those defaults itself.
 * A press on a list's scrollbar targets the list box, so pressing the box
 * stands in for it.
 */
const pressMouse = (target: HTMLElement | null | undefined): MouseEvent => {
  if (target === null || target === undefined) {
    throw new Error("Nothing to press.");
  }
  const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    target.dispatchEvent(down);
    if (!down.defaultPrevented) {
      const focusable = target.closest<HTMLElement>("[tabindex], button");
      if (focusable === null) {
        (document.activeElement as HTMLElement | null)?.blur();
      } else {
        focusable.focus();
      }
    }
    target.dispatchEvent(new Event("pointerup", { bubbles: true }));
    target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  return down;
};

// Jump list follow-up 2: a press inside the list never closes it; Esc, a
// pick, a press outside and Tab out do.
describe("a press inside the list", () => {
  beforeEach(() => {
    mount(false);
    click(button());
    expect(options()).toHaveLength(3);
    expect(document.activeElement).toBe(options()[1]);
  });

  it("on the list box itself, as on its scrollbar, leaves it open with focus on the row", () => {
    const box = list();
    expect(box).not.toBeNull();
    const down = pressMouse(box);
    expect(down.defaultPrevented).toBe(true);
    expect(list()).not.toBeNull();
    expect(button()?.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(options()[1]);
    expect(title()).toBe("Logs keep card numbers");
    // The arrows still move, since focus never left the rows.
    press("ArrowDown");
    expect(document.activeElement).toBe(options()[2]);
  });

  it("twice on the list box leaves it open", () => {
    pressMouse(list());
    pressMouse(list());
    expect(list()).not.toBeNull();
    expect(document.activeElement).toBe(options()[1]);
  });

  it("mousedown on a row's title moves focus to that row and leaves it open", () => {
    const words = options()[0]?.querySelector<HTMLElement>(".entry-title");
    expect(words).not.toBeNull();
    const down = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      words?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      words?.dispatchEvent(down);
      // The browser's default: focus the row, the focusable element pressed.
      options()[0]?.focus();
    });
    expect(down.defaultPrevented).toBe(false);
    expect(list()).not.toBeNull();
    expect(document.activeElement).toBe(options()[0]);
    expect(title()).toBe("Logs keep card numbers");
  });

  it("that drops focus to nowhere anyway leaves it open", () => {
    // A browser that ignores preventDefault on a scrollbar press.
    act(() => {
      options()[1]?.blur();
    });
    expect(document.activeElement).toBe(document.body);
    expect(list()).not.toBeNull();
    expect(button()?.getAttribute("aria-expanded")).toBe("true");
  });

  it("then Esc still closes only the list and focuses the button", () => {
    pressMouse(list());
    expect(press("Escape").defaultPrevented).toBe(true);
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(button());
    expect(title()).toBe("Logs keep card numbers");
  });

  it("then a click on a row still picks it and closes the list", () => {
    pressMouse(list());
    pressMouse(options()[2]);
    expect(title()).toBe("Debug page is public");
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it("then Enter still picks the focused row and closes the list", () => {
    pressMouse(list());
    press("ArrowUp");
    expect(document.activeElement).toBe(options()[0]);
    press("Enter");
    expect(title()).toBe("Spoofed login token");
    expect(list()).toBeNull();
  });

  it("then a press outside the list and its button closes it", () => {
    pressMouse(list());
    expect(list()).not.toBeNull();
    const outside = host.querySelector<HTMLElement>("#detail-title");
    expect(outside).not.toBeNull();
    pressMouse(outside);
    expect(list()).toBeNull();
    expect(button()?.getAttribute("aria-expanded")).toBe("false");
    expect(title()).toBe("Logs keep card numbers");
  });

  it("then a press on another button outside closes it", () => {
    const previous = host.querySelector<HTMLElement>(
      '[aria-label="Previous threat"]',
    );
    expect(previous).not.toBeNull();
    act(() => {
      previous?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(list()).toBeNull();
  });

  it("closes when Tab moves focus to the next control, and does not trap it", () => {
    const tab = press("Tab");
    expect(tab.defaultPrevented).toBe(false);
    // jsdom does not move focus on Tab; the browser goes to the next
    // control, Previous threat.
    const previous = host.querySelector<HTMLElement>(
      '[aria-label="Previous threat"]',
    );
    act(() => {
      previous?.focus();
    });
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(previous);
  });

  it("stays open when Shift+Tab moves focus to its own button", () => {
    act(() => {
      button()?.focus();
    });
    expect(list()).not.toBeNull();
    expect(document.activeElement).toBe(button());
  });
});

describe("picking a row", () => {
  it("at 1440 scrolls the page's own scroll box to the row, not the modal", () => {
    mount(false);
    click(button());
    click(options()[2]);
    expect(title()).toBe("Debug page is public");
    expect(intoView).toEqual([]);
    expect(scrolledTo.map(({ element }) => element.className)).toEqual([
      "page-view",
    ]);
    // The picked threat's gutter tag is the one in the row scrolled to.
    const tag = host.querySelector(
      '.page-view .gutter-tag[aria-current="true"]',
    );
    expect(tag?.closest(".page-row")?.textContent).toContain(
      "The debug page is on.",
    );
  });

  it("at 500 px opens in the card and brings the row to the top", () => {
    mount(true);
    expect(host.querySelector(".panel")).toBeNull();
    const card = host.querySelector(".threat-card");
    expect(card?.querySelector(".order-button")).toBe(button());
    click(button());
    expect(card?.querySelector('[role="listbox"]')).toBe(list());
    click(options()[0]);
    expect(title()).toBe("Spoofed login token");
    expect(list()).toBeNull();
    expect(intoView).toHaveLength(1);
    expect(intoView[0]?.element.classList.contains("page-row")).toBe(true);
    expect(intoView[0]?.element.textContent).toContain(
      "Users sign in with a token.",
    );
    expect(intoView[0]?.options).toMatchObject({ block: "start" });
    expect(document.activeElement).toBe(button());
  });
});

describe("orderListKey", () => {
  const key = (
    name: string,
    mod: Partial<KeyboardEvent> = {},
  ): ReturnType<typeof orderListKey> =>
    orderListKey({
      key: name,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      target: null,
      ...mod,
    });

  it("reads the arrows, Home, End, Enter and Space, and nothing else", () => {
    expect(
      ["ArrowDown", "ArrowUp", "Home", "End", "Enter", " ", "j", "Escape"].map(
        (name) => key(name),
      ),
    ).toEqual([
      "next",
      "previous",
      "first",
      "last",
      "pick",
      "pick",
      null,
      null,
    ]);
    expect(key("ArrowDown", { altKey: true })).toBeNull();
  });
});

describe("the list's style", () => {
  const css = readFileSync(
    join(import.meta.dirname, "../static/map/src/styles.css"),
    "utf8",
  );

  it("is a popover under the button that scrolls when long", () => {
    const rule = /\.order-list \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("position: absolute;");
    expect(rule).toContain("overflow-y: auto;");
    expect(rule).toMatch(/max-height: /);
  });

  it("uses only --ds- tokens", () => {
    const rules = [
      ...css.matchAll(/\.order-(?:wrap|button|list|option)[^{]*\{([^}]*)\}/g),
    ].map(([, body]) => body ?? "");
    expect(rules.length).toBeGreaterThan(2);
    for (const rule of rules) {
      for (const [, value] of rule.matchAll(/var\((--[\w-]+)/g)) {
        expect(value).toMatch(/^--ds-/);
      }
      expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b(?![^(]*\))/i);
    }
  });
});
