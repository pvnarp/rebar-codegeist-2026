import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The three threat lists in the review: the jump list ("7 of 17"), a
// sentence's +N list, and the panel's "Also on <part>" rows. Each row is
// a severity tag, then a title. The tag sits in a fixed-width column, so
// every title starts at one x, left aligned, and a wrapped title stays
// under its own start.

/** styles.css with its comments taken out. */
const css = readFileSync(
  new URL("../static/map/src/styles.css", import.meta.url),
  "utf8",
).replace(/\/\*[\s\S]*?\*\//g, "");

/** Every rule, in source order, as its selectors and declarations. */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
  ([, head = "", body = ""]) => ({
    selectors: head.split(",").map((one) => one.trim()),
    body,
  }),
);

/** The value of `property` the browser uses for `selector`: the last one set. */
const used = (selector: string, property: string): string =>
  rules
    .filter(({ selectors }) => selectors.includes(selector))
    .flatMap(({ body }) => [
      ...body.matchAll(new RegExp(`(?:^|;|\\s)${property}:\\s*([^;]+);`, "g")),
    ])
    .map(([, value = ""]) => value.trim())
    .at(-1) ?? "";

const ROWS = [".order-option", ".count-entry", ".other-threat"];

describe("the threat list rows", () => {
  it.each(ROWS)("%s lays out as a grid", (row) => {
    expect(used(row, "display")).toBe("grid");
  });

  it.each(ROWS)("%s gives the tag a fixed-width first column", (row) => {
    expect(used(row, "grid-template-columns")).toMatch(
      /^\d+(?:\.\d+)?(?:px|rem) minmax\(0, 1fr\)$/,
    );
  });

  it("uses one tag column width in all three lists", () => {
    const widths = new Set(
      ROWS.map((row) => used(row, "grid-template-columns")),
    );
    expect(widths.size).toBe(1);
  });

  it.each(ROWS)("%s left-aligns its title", (row) => {
    expect(used(row, "text-align")).toBe("left");
  });

  it.each(ROWS)("%s keeps the tag on the title's first line", (row) => {
    expect(used(row, "align-items")).toBe("start");
  });

  it.each(ROWS)(
    "%s keeps each tag its own width, at the column's start",
    (row) => {
      expect(used(row, "justify-items")).toBe("start");
    },
  );
});

describe("the Also on rows", () => {
  it("stack one under another, not wrapped side by side", () => {
    expect(used(".others", "display")).toBe("grid");
    expect(used(".others", "flex-wrap")).toBe("");
  });
});
