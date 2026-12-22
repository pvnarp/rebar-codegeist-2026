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

// Tag order follow-up 3: a row's gutter tags are worst severity first,
// ties in sentence order, and clearing the pick takes away every ring.

const rows = pageRows(pageBlocks(EP_ADF), EP_SENTENCES, pageSections(EP_ADF));

/** The page view's props, built from the threats as Review builds them. */
function propsFor(
  threats: readonly ReviewedThreat[],
  picked: ReviewedThreat | null,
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
  };
}

/** The page view drawn into a fresh element. */
function draw(props: Parameters<typeof PageView>[0]): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<PageView {...props} />);
  return host;
}

/** The severity tags in the gutter of the row that holds a sentence. */
function tagsBeside(host: HTMLElement, sid: string): HTMLElement[] {
  const row = host.querySelector(`#sentence-${sid}`)?.closest(".page-row");
  expect(row, `row of ${sid}`).not.toBeNull();
  return [...(row?.querySelectorAll<HTMLElement>(".gutter .sev-tag") ?? [])];
}

const words = (tags: readonly HTMLElement[]): (string | null)[] =>
  tags.map((tag) => tag.textContent);

/** A sample threat by id, failing loudly when the sample changes. */
function threat(id: string): ReviewedThreat {
  const found = EP_THREATS.find((one) => one.id === id);
  if (found === undefined) {
    throw new Error(`The Event pipeline sample has no threat ${id}.`);
  }
  return found;
}

/** A sample threat given one more quote, a sentence found by its text. */
function withQuote(id: string, text: string): ReviewedThreat {
  const base = threat(id);
  const sid = EP_SENTENCES.find((one) => one.text === text)?.sid;
  if (sid === undefined) {
    throw new Error(`The sample has no sentence "${text}".`);
  }
  return {
    ...base,
    source: [...base.source, sid],
    quotes: [...base.quotes, text],
  };
}

const swap = (picked: ReviewedThreat): ReviewedThreat[] =>
  EP_THREATS.map((one) => (one.id === picked.id ? picked : one));

describe("a row's gutter tags, worst severity first (Event pipeline)", () => {
  it("has the row of s12 to s15 holding LOW on s13 before HIGH on s14", () => {
    // The sample row where sentence order and severity order differ.
    expect(rows.find(({ sids }) => sids.includes("s13"))?.sids).toEqual([
      "s12",
      "s13",
      "s14",
      "s15",
    ]);
    expect(threat("ep-collector-shape").severity).toBe("Low");
    expect(threat("ep-collector-shape").source).toEqual(["s13"]);
    expect(threat("inbound-callback-spoofing").severity).toBe("High");
    expect(threat("inbound-callback-spoofing").source).toEqual(["s14"]);
  });

  it("shows that row's tags HIGH then LOW", () => {
    const host = draw(propsFor(EP_THREATS, threat("sensitive-data-at-rest")));
    expect(words(tagsBeside(host, "s13"))).toEqual(["HIGH", "LOW"]);
  });

  it("sorts the picked threat's extra tag by its severity too", () => {
    // Synthetic: inbound-callback-spoofing (High, on s14) also quotes s15,
    // which has no tag, so s15 gets its extra ringed tag after LOW.
    const picked = withQuote(
      "inbound-callback-spoofing",
      EP_SENTENCES.find(({ sid }) => sid === "s15")?.text ?? "",
    );
    const host = draw(propsFor(swap(picked), picked));
    const tags = tagsBeside(host, "s15");
    expect(words(tags)).toEqual(["HIGH", "HIGH", "LOW"]);
    expect(tags.map((tag) => tag.classList.contains("picked"))).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("keeps sentence order for a tie", () => {
    // Synthetic: threat 7 (High) also quotes s35, after High on s33.
    const picked = withQuote(
      "sensitive-data-at-rest",
      EP_SENTENCES.find(({ sid }) => sid === "s35")?.text ?? "",
    );
    const host = draw(propsFor(swap(picked), picked));
    const tags = tagsBeside(host, "s35");
    expect(words(tags)).toEqual(["HIGH", "HIGH", "MEDIUM"]);
    expect(tags.map((tag) => tag.classList.contains("picked"))).toEqual([
      false,
      true,
      false,
    ]);
  });
});

describe("clearing the pick", () => {
  // Synthetic, as in page-view-quote-tags: threat 7 also quotes s23.
  const picked = withQuote(
    "sensitive-data-at-rest",
    "raw-events; 90 days; full payloads.",
  );
  const threats = swap(picked);

  it("takes away every ring, the extra tag beside s27 too", () => {
    // Threat 7's own tag moves to s23, the first quote in page order, so
    // s27, its card numbers sentence, is the one with no tag of its own.
    const before = draw(propsFor(threats, picked));
    const ringed = before.querySelectorAll(".sev-tag.picked").length;
    expect(ringed).toBeGreaterThan(0);
    expect(ringed).toBe(2);
    expect(words(tagsBeside(before, "s23"))).toEqual(["HIGH"]);
    expect(words(tagsBeside(before, "s27"))).toEqual(["HIGH"]);

    const after = draw(propsFor(threats, null));
    expect(after.querySelectorAll(".sev-tag.picked")).toHaveLength(0);
    expect(tagsBeside(after, "s27")).toHaveLength(0);
    expect(
      after
        .querySelector("#sentence-s27")
        ?.closest(".page-row")
        ?.querySelectorAll(".gutter-group"),
    ).toHaveLength(0);
    // Threat 7's own tag on s23 stays, with no ring.
    expect(words(tagsBeside(after, "s23"))).toEqual(["HIGH"]);
  });
});
