import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { adfToBlocks, type AdfNode } from "../src/page/adf-text";
import { toSentences } from "../src/page/sentences";

// Each answer key in docs/evidence cites Rebar sentences by id and
// exact text. Every cited sentence must come out of Rebar's own splitter,
// exactly once, for the key's page. This catches a copy error in a key.

const KEYS: Record<string, string> = {
  "key-refunds.md": "samples/refunds-service.adf.json",
  "key-rebar.md": "samples/rebar.adf.json",
  "key-kep-277.md": "docs/evidence/sample-kep-277.adf.json",
  "key-sso.md": "docs/evidence/sample-sso.adf.json",
  "key-file-sharing.md": "docs/evidence/sample-file-sharing.adf.json",
  "key-event-pipeline.md": "docs/evidence/sample-event-pipeline.adf.json",
};

const CITE = /^\s*- Cite (s\d+): (.+)$/;

function read(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

describe.each(Object.entries(KEYS))("%s", (key, page) => {
  const cites = read(`docs/evidence/${key}`)
    .split("\n")
    .flatMap((line) => {
      const match = CITE.exec(line);
      return match ? [{ sid: match[1], text: match[2] }] : [];
    });
  const sentences = toSentences(adfToBlocks(JSON.parse(read(page)) as AdfNode));

  it("cites at least one sentence", () => {
    expect(cites.length).toBeGreaterThan(0);
  });

  it.each(cites)(
    "$sid appears exactly once in the splitter's output",
    (cite) => {
      const hits = sentences.filter(({ text }) => text === cite.text);
      expect(hits).toHaveLength(1);
      expect(hits[0]?.sid).toBe(cite.sid);
    },
  );
});
