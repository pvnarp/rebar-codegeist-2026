import { describe, expect, it } from "vitest";
import { MAX_PASTE, MAX_TITLE } from "../src/api/limits";
import { looksLikeDesign } from "../src/page/design-check";
import { textToDoc } from "../src/page/sample-page";
import { adfToBlocks } from "../src/page/adf-text";
import { toSentences } from "../src/page/sentences";
import {
  EXAMPLE_DESIGN,
  EXAMPLE_TITLE,
  PASTE_GUIDE,
} from "../static/welcome/src/paste";

describe("the paste tab", () => {
  it("asks for what a design needs, and no secrets", () => {
    expect(PASTE_GUIDE).toBe(
      "Paste a design doc: what the system does, who uses it, its parts and how data moves between them, where data is stored, how people sign in. Don't paste secrets.",
    );
  });

  it("fills in an example that fits the limits and reads as a design", () => {
    expect(EXAMPLE_TITLE.length).toBeLessThanOrEqual(MAX_TITLE);
    expect(EXAMPLE_DESIGN.length).toBeLessThanOrEqual(MAX_PASTE);
    const doc = textToDoc(EXAMPLE_DESIGN);
    expect(looksLikeDesign(doc, toSentences(adfToBlocks(doc)))).toBe(true);
  });
});
