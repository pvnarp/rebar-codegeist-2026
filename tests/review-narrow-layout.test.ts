import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// At a small width (a 500 px modal) the full-screen review turns into one
// column: the top bar and toolbar wrap, the page rows keep a narrow
// gutter beside the text, and there is no fixed 380 or 440 px panel
// column (the open threat is a card under its sentence instead).

/** styles.css with its comments taken out. */
function styles(): string {
  return readFileSync(
    new URL("../static/map/src/styles.css", import.meta.url),
    "utf8",
  ).replace(/\/\*[\s\S]*?\*\//g, "");
}

/** The body of each `@media (max-width: Npx)` block, with its N. */
function mediaBlocks(css: string): { width: number; body: string }[] {
  const blocks: { width: number; body: string }[] = [];
  const opener = /@media\s*\(max-width:\s*(\d+)px\)\s*\{/g;
  for (let match = opener.exec(css); match; match = opener.exec(css)) {
    let depth = 1;
    let index = opener.lastIndex;
    while (depth > 0 && index < css.length) {
      if (css[index] === "{") depth += 1;
      if (css[index] === "}") depth -= 1;
      index += 1;
    }
    blocks.push({
      width: Number(match[1]),
      body: css.slice(opener.lastIndex, index - 1),
    });
  }
  return blocks;
}

/** The declarations of the rule whose selector list is exactly `selector`. */
function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|[{}])\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(
    css,
  );
  return match?.[1] ?? "";
}

/** The narrow block: the one that turns the review body into one column. */
function narrow(): { width: number; body: string } {
  const block = mediaBlocks(styles()).find(({ body }) =>
    /display:\s*block/.test(rule(body, ".review-body")),
  );
  if (block === undefined) {
    throw new Error("No small-screen block for the review.");
  }
  return block;
}

describe("the full-screen review at a small width", () => {
  it("has a breakpoint between a phone and a laptop", () => {
    const { width } = narrow();
    expect(width).toBeGreaterThanOrEqual(600);
    expect(width).toBeLessThan(1024);
  });

  it("lets the whole view grow and scroll instead of a fixed 100vh", () => {
    expect(rule(narrow().body, ".rebar.full")).toMatch(/height:\s*auto/);
  });

  it("wraps the top bar and the toolbar", () => {
    const { body } = narrow();
    const top = rule(body, ".review-top");
    expect(top).toMatch(/flex-wrap:\s*wrap/);
    expect(top).toMatch(/height:\s*auto/);
    expect(rule(body, ".work-head")).toMatch(/flex-wrap:\s*wrap/);
  });

  it("has no fixed panel column", () => {
    const review = rule(narrow().body, ".review-body");
    expect(review).toMatch(/display:\s*block/);
    expect(review).not.toMatch(/\d+px/);
  });

  it("gives page rows two columns: the gutter, then the text", () => {
    const rows = rule(narrow().body, ".page-row");
    expect(rows).toMatch(/grid-template-columns:\s*\d+px minmax\(0, 1fr\);/);
  });

  it("has no margin or edge strip column left to size", () => {
    const { body } = narrow();
    expect(body).not.toContain(".margin");
    expect(rule(body, ".page-wrap")).not.toMatch(/grid-template-columns/);
  });
});
