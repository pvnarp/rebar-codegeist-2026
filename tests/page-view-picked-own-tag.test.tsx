// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  EP_ADF,
  EP_SENTENCES,
  EP_THREATS,
} from "../scripts/screenshots/event-pipeline";
import type { ReviewedThreat } from "../src/api/types";
import { pageBlocks } from "../src/page/page-blocks";
import { pageSections } from "../src/page/sections";
import { PageView } from "../static/map/src/PageView";
import {
  anchors,
  pageOrder,
  pageRows,
  pinsByRow,
} from "../static/map/src/review-model";
import { sourceSentences } from "../static/map/src/source";

// The bridge needs the Forge host; the page view never calls it.
vi.mock("@forge/bridge", () => ({ router: {} }));

// Own tag follow-up: a sentence holding the picked threat shows the
// picked threat's own tag, outlined, with +N for the rest. No tag of
// another severity is ever outlined.

const rows = pageRows(pageBlocks(EP_ADF), EP_SENTENCES, pageSections(EP_ADF));

/** The page view's props, built from the threats as Review builds them. */
function propsFor(
  threats: readonly ReviewedThreat[],
  picked: ReviewedThreat | null,
  peekSid: string | null = null,
): Parameters<typeof PageView>[0] {
  const anchorOf = anchors(threats, EP_SENTENCES);
  const ordered = pageOrder(threats, anchorOf);
  return {
    rows,
    sentences: EP_SENTENCES,
    pins: pinsByRow(rows, ordered, anchorOf),
    unplaced: ordered.filter(({ id }) => !anchorOf.has(id)).map(({ id }) => id),
    threatOf: new Map(threats.map((threat) => [threat.id, threat])),
    anchorOf,
    citedBy: new Map(),
    picked,
    pickedSids:
      picked === null ? new Set() : sourceSentences(picked, EP_SENTENCES),
    onPick: () => undefined,
    peekSid,
  };
}

/** The page view drawn into a fresh element. */
function draw(props: Parameters<typeof PageView>[0]): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<PageView {...props} />);
  return host;
}

/** The gutter of the row that holds a sentence. */
function gutterOf(host: HTMLElement, sid: string): HTMLElement {
  const gutter = host
    .querySelector(`#sentence-${sid}`)
    ?.closest(".page-row")
    ?.querySelector<HTMLElement>(".gutter");
  if (gutter === null || gutter === undefined) {
    throw new Error(`No gutter for ${sid}.`);
  }
  return gutter;
}

const tagWords = (gutter: HTMLElement): (string | null)[] =>
  [...gutter.querySelectorAll(".sev-tag")].map((tag) => tag.textContent);

const ringed = (gutter: HTMLElement): (string | null)[] =>
  [...gutter.querySelectorAll(".sev-tag.picked")].map((tag) => tag.textContent);

/** A sample threat by id, failing loudly when the sample changes. */
function threat(id: string): ReviewedThreat {
  const found = EP_THREATS.find((one) => one.id === id);
  if (found === undefined) {
    throw new Error(`The Event pipeline sample has no threat ${id}.`);
  }
  return found;
}

const sentence = (sid: string): string => {
  const found = EP_SENTENCES.find((one) => one.sid === sid);
  if (found === undefined) {
    throw new Error(`The sample has no sentence ${sid}.`);
  }
  return found.text;
};

/** A sample threat moved to other sentences. */
const on = (id: string, sids: string[]): ReviewedThreat => ({
  ...threat(id),
  source: sids,
  quotes: sids.map(sentence),
});

const swap = (...changed: ReviewedThreat[]): ReviewedThreat[] =>
  EP_THREATS.map((one) => changed.find((other) => other.id === one.id) ?? one);

describe("the sample's row of s32 to s35", () => {
  it("holds HIGH on s33 and MEDIUM (threat 11) on s34", () => {
    expect(rows.find(({ sids }) => sids.includes("s33"))?.sids).toEqual([
      "s32",
      "s33",
      "s34",
      "s35",
    ]);
    expect(threat("ep-wiki-password").severity).toBe("High");
    expect(threat("ep-wiki-password").source).toEqual(["s33"]);
    expect(threat("ep-replay").severity).toBe("Medium");
    expect(threat("ep-replay").source).toEqual(["s34"]);
  });

  it("rings the picked MEDIUM tag and not the HIGH beside it", () => {
    const gutter = gutterOf(
      draw(propsFor(EP_THREATS, threat("ep-replay"))),
      "s34",
    );
    expect(tagWords(gutter)).toEqual(["HIGH", "MEDIUM"]);
    expect(ringed(gutter)).toEqual(["MEDIUM"]);
  });
});

describe("a MEDIUM threat sharing a sentence with a HIGH", () => {
  // Synthetic: threat 11 (Medium) moved onto s33, beside the wiki
  // password threat (High). The sample has no sentence with two threats.
  const replay = on("ep-replay", ["s33"]);
  const threats = swap(replay);

  it("shows the picked MEDIUM tag, ringed, with +1, and no ringed HIGH", () => {
    const gutter = gutterOf(draw(propsFor(threats, replay)), "s33");
    expect(tagWords(gutter)).toEqual(["MEDIUM"]);
    expect(ringed(gutter)).toEqual(["MEDIUM"]);
    expect(gutter.querySelector(".gutter-more")?.textContent).toBe("+1");
    const tag = gutter.querySelector(".gutter-tag");
    expect(tag?.getAttribute("aria-label")).toBe(
      `Medium threat: ${replay.title}, 1 more on this sentence`,
    );
    expect(tag?.getAttribute("aria-current")).toBe("true");
  });

  it("keeps the list worst first, the picked one marked", () => {
    const gutter = gutterOf(draw(propsFor(threats, replay, "s33")), "s33");
    const entries = [...gutter.querySelectorAll(".count-entry")];
    expect(entries.map((entry) => entry.getAttribute("aria-label"))).toEqual([
      `High threat: ${threat("ep-wiki-password").title}`,
      `Medium threat: ${replay.title}`,
    ]);
    expect(entries.map((entry) => entry.getAttribute("aria-current"))).toEqual([
      null,
      "true",
    ]);
  });

  it("shows the HIGH, ringed, when the HIGH is picked", () => {
    const gutter = gutterOf(
      draw(propsFor(threats, threat("ep-wiki-password"))),
      "s33",
    );
    expect(tagWords(gutter)).toEqual(["HIGH"]);
    expect(ringed(gutter)).toEqual(["HIGH"]);
  });

  it("keeps the worst tag, with no ring, when another threat is picked", () => {
    const gutter = gutterOf(
      draw(propsFor(threats, threat("sensitive-data-at-rest"))),
      "s33",
    );
    expect(tagWords(gutter)).toEqual(["HIGH"]);
    expect(ringed(gutter)).toEqual([]);
  });

  it("rings nothing once the pick is cleared", () => {
    const host = draw(propsFor(threats, null));
    expect(tagWords(gutterOf(host, "s33"))).toEqual(["HIGH"]);
    expect(host.querySelectorAll(".sev-tag.picked")).toHaveLength(0);
  });
});

describe("threat 7 quoting a sentence with a CRITICAL tag", () => {
  // Synthetic: threat 7 (card numbers at rest, High) also quotes s21,
  // whose own tag is the SQL threat (Critical).
  const seven = on("sensitive-data-at-rest", ["s27", "s21"]);
  const host = draw(propsFor(swap(seven), seven));

  it("shows threat 7's HIGH, ringed, with +1, and no ringed CRITICAL", () => {
    const gutter = gutterOf(host, "s21");
    expect(tagWords(gutter)).toEqual(["HIGH"]);
    expect(ringed(gutter)).toEqual(["HIGH"]);
    expect(gutter.querySelector(".gutter-more")?.textContent).toBe("+1");
  });

  it("keeps the extra ringed tag on s27, which has no tag of its own", () => {
    const gutter = gutterOf(host, "s27");
    expect(tagWords(gutter)).toEqual(["HIGH"]);
    expect(ringed(gutter)).toEqual(["HIGH"]);
  });

  it("rings no tag of another severity anywhere on the page", () => {
    const words = [...host.querySelectorAll(".sev-tag.picked")].map(
      (tag) => tag.textContent,
    );
    expect(words.length).toBeGreaterThan(0);
    expect(words.every((word) => word === "HIGH")).toBe(true);
  });
});
