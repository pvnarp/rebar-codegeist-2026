// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  EP_ADF,
  EP_SENTENCES,
  EP_THREATS,
} from "../scripts/screenshots/event-pipeline";
import type { ReviewedThreat, Sentence } from "../src/api/types";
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

// Review view item 2: when a threat is picked, every sentence it quotes
// has an outlined tag beside it in the gutter: the picked threat's own,
// with +N for the sentence's own threats, or alone when it has none.

/** The page view's props, built from the threats as Review builds them. */
function propsFor(
  threats: readonly ReviewedThreat[],
  sentences: readonly Sentence[],
  rows: ReturnType<typeof pageRows>,
  picked: ReviewedThreat,
): Parameters<typeof PageView>[0] {
  const anchorOf = anchors(threats, sentences);
  const ordered = pageOrder(threats, anchorOf);
  return {
    rows,
    sentences,
    pins: pinsByRow(rows, ordered, anchorOf),
    unplaced: ordered.filter(({ id }) => !anchorOf.has(id)).map(({ id }) => id),
    threatOf: new Map(threats.map((threat) => [threat.id, threat])),
    anchorOf,
    citedBy: new Map(),
    picked,
    pickedSids: sourceSentences(picked, sentences),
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

const outlined = (tags: readonly HTMLElement[]): HTMLElement[] =>
  tags.filter((tag) => tag.classList.contains("picked"));

describe("the picked threat's tag beside every sentence it quotes (Event pipeline)", () => {
  // Synthetic for this case: threat 7 quotes only s27 in EP_THREATS, so
  // here it also quotes "raw-events; 90 days; full payloads." (s23).
  const SECOND = "raw-events; 90 days; full payloads.";
  const base = EP_THREATS[6];
  if (base === undefined) {
    throw new Error("The Event pipeline fixture has no threat 7.");
  }
  const secondSid = EP_SENTENCES.find(({ text }) => text === SECOND)?.sid;
  if (secondSid === undefined) {
    throw new Error(`The sample has no sentence "${SECOND}".`);
  }
  const picked: ReviewedThreat = {
    ...base,
    source: [...base.source, secondSid],
    quotes: [...base.quotes, SECOND],
  };
  const threats = EP_THREATS.map((threat) =>
    threat.id === picked.id ? picked : threat,
  );
  const rows = pageRows(pageBlocks(EP_ADF), EP_SENTENCES, pageSections(EP_ADF));
  const host = draw(propsFor(threats, EP_SENTENCES, rows, picked));
  // Each quote's sentence, found by its text, not by the threat's ids.
  const quoted = picked.quotes.map(
    (quote) => EP_SENTENCES.find(({ text }) => text === quote)?.sid ?? "",
  );

  it("is threat 7, the card numbers threat, quoting two sentences", () => {
    expect(picked.title).toBe("Stored records expose sensitive data in full");
    expect(picked.quotes[0]).toContain("card numbers");
    expect(quoted).toEqual(["s27", "s23"]);
  });

  it("puts one outlined tag, in the picked threat's severity, beside each quoted sentence", () => {
    for (const sid of quoted) {
      const ring = outlined(tagsBeside(host, sid));
      expect(
        ring.map((tag) => tag.textContent),
        sid,
      ).toEqual(["HIGH"]);
      expect(ring[0]?.classList.contains("sev-tag-high"), sid).toBe(true);
    }
  });

  it("outlines no tag in a row with no quoted sentence", () => {
    const quotedRows = new Set(
      quoted.map((sid) =>
        host.querySelector(`#sentence-${sid}`)?.closest(".page-row"),
      ),
    );
    const others = [...host.querySelectorAll(".page-row")].filter(
      (row) => !quotedRows.has(row),
    );
    expect(others.length).toBeGreaterThan(10);
    for (const row of others) {
      expect(row.querySelectorAll(".sev-tag.picked")).toHaveLength(0);
    }
  });

  it("shows the extra tag only while the threat is picked", () => {
    // s27's row has no tag of its own: with another threat picked, none.
    const other = threats.find(({ id }) => id === "ep-sql");
    if (other === undefined) {
      throw new Error("The fixture has no ep-sql threat.");
    }
    const again = draw(propsFor(threats, EP_SENTENCES, rows, other));
    expect(tagsBeside(again, "s27")).toHaveLength(0);
    expect(tagsBeside(host, "s27")).toHaveLength(1);
  });
});

describe("a quoted sentence with another threat's tag", () => {
  const make = (
    id: string,
    severity: ReviewedThreat["severity"],
    source: string[],
    sentences: readonly Sentence[],
  ): ReviewedThreat => ({
    id,
    part: "Login",
    stride: "S",
    title: id,
    attackStory: [],
    likelihood: { level: "medium", why: "" },
    impact: { level: "high", why: "" },
    severity,
    source,
    mitigation: "",
    acceptanceCriteria: [],
    origin: "ai",
    quotes: source.map(
      (sid) => sentences.find((one) => one.sid === sid)?.text ?? "",
    ),
    review: {
      status: "draft",
      dismissReason: null,
      reviewedBy: null,
      reviewedAt: null,
    },
    current: true,
    story: null,
  });
  const sentences: Sentence[] = [
    { sid: "s1", text: "Users sign in with a token." },
    { sid: "s2", text: "Payments are logged." },
  ];
  const picked = make("t1", "Medium", ["s1", "s2"], sentences);
  const other = make("t2", "Critical", ["s2"], sentences);
  const rows = [
    { kind: "paragraph" as const, sids: ["s1"] },
    { kind: "paragraph" as const, sids: ["s2"] },
  ];
  const host = draw(propsFor([picked, other], sentences, rows, picked));

  // Own tag follow-up: the picked threat's own tag leads, outlined, with
  // +N for that sentence's own tag; the CRITICAL is never outlined.
  it("shows the picked threat's own tag there, outlined, with +1", () => {
    const tags = tagsBeside(host, "s2");
    expect(tags.map((tag) => tag.textContent)).toEqual(["MEDIUM"]);
    expect(outlined(tags).map((t) => t.textContent)).toEqual(["MEDIUM"]);
    expect(
      host
        .querySelector("#sentence-s2")
        ?.closest(".page-row")
        ?.querySelector(".gutter-more")?.textContent,
    ).toBe("+1");
    expect(outlined(tagsBeside(host, "s1")).map((t) => t.textContent)).toEqual([
      "MEDIUM",
    ]);
  });
});
