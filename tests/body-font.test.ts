import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Page text and quotes in the full-screen review, the stories map and the
// summary card use Confluence's body font through the Atlassian token
// font.family.body (--ds-font-family-body in @atlaskit/tokens 1.61.0, the
// copy @forge/bridge ships), never Georgia or another serif.

const SRC = new URL("../static/map/src/", import.meta.url);

/** styles.css with its comments taken out. */
function styles(): string {
  return readFileSync(new URL("styles.css", SRC), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
}

/** The declarations of the rule whose selector is exactly `selector`. */
function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(
    css,
  );
  return match?.[1] ?? "";
}

/** A serif family: Georgia, Times New Roman, or `serif` (not `sans-serif`). */
const SERIF = /georgia|times new roman|(?<!sans-)\bserif\b/i;

const QUOTE_RULES = [
  ".page-text",
  ".panel-quote blockquote",
  ".worst-quote blockquote",
  ".trail-quote",
];

describe("page text and quotes use the body font token", () => {
  it.each(QUOTE_RULES)("%s reads --ds-font-family-body", (selector) => {
    const body = rule(styles(), selector);
    expect(body).not.toBe("");
    expect(body).toMatch(/font-family:\s*var\(\s*--ds-font-family-body\s*,/);
    expect(body).not.toMatch(SERIF);
  });

  it("styles.css names no serif family anywhere", () => {
    expect(styles()).not.toMatch(SERIF);
  });

  it("no inline style in the map source names a serif family", () => {
    const files = readdirSync(SRC).filter((name) => /\.tsx?$/.test(name));
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      const text = readFileSync(new URL(name, SRC), "utf8");
      expect({ name, serif: SERIF.test(text) }).toEqual({
        name,
        serif: false,
      });
    }
  });
});
