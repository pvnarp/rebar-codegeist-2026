import { adfToBlocks, type AdfNode } from "./adf-text";
import { toSentences } from "./sentences";

/** How a block of the page reads. */
export type BlockKind = "heading" | "paragraph" | "bullet" | "row";

/**
 * One block of the page as the review draws it: a heading with its text,
 * or a paragraph, list item or table row with the ids of its sentences.
 * Only a heading carries text; the review shows every other block from
 * the saved sentences, so it shows exactly what the draft read.
 */
export interface PageBlock {
  kind: BlockKind;
  /** The heading's text; absent on other blocks. */
  text?: string;
  /** The heading's level, 1 to 6; absent on other blocks. */
  level?: number;
  /** The sentence ids in the block, in order; empty on a heading. */
  sids: string[];
}

/** Nodes whose text is one block per line. */
const TEXT_BLOCKS = new Set(["paragraph", "taskItem", "decisionItem"]);

/** Never more than this many characters of a heading. */
const HEADING_MAX = 120;

/**
 * Rebuilds the page's blocks from its ADF, numbering sentences the same
 * way a draft does, so each block's ids match the saved sentences of the
 * same page version. A heading inside a part of the page the draft skips
 * (Rebar's own Security review, a hidden excerpt) is skipped with it.
 *
 * The blocks are checked against the draft's own reading of the page:
 * when their text, in order, is not exactly what adfToBlocks reads, the
 * model is wrong for this page and null is returned, so the review falls
 * back to one row per sentence.
 *
 * @param doc The parsed ADF document.
 * @returns The blocks in page order, or null when they don't match.
 */
export function pageBlocks(doc: AdfNode): PageBlock[] | null {
  const found: { kind: BlockKind; text: string; level?: number }[] = [];
  walk(doc, false, found);
  const lines = found.filter(({ kind }) => kind !== "heading");
  const expected = adfToBlocks(doc);
  if (
    lines.length !== expected.length ||
    lines.some(({ text }, index) => text !== expected[index])
  ) {
    return null;
  }
  let next = 1;
  const blocks: PageBlock[] = [];
  for (const { kind, text, level } of found) {
    if (kind === "heading") {
      blocks.push({ kind, text, level: level ?? 1, sids: [] });
      continue;
    }
    const count = toSentences([text]).length;
    const sids = Array.from(
      { length: count },
      (_, index) => `s${String(next + index)}`,
    );
    next += count;
    if (sids.length > 0) {
      blocks.push({ kind, sids });
    }
  }
  return next - 1 === toSentences(expected).length ? blocks : null;
}

function walk(
  node: AdfNode,
  inList: boolean,
  found: { kind: BlockKind; text: string; level?: number }[],
): void {
  if (node.type === "heading") {
    const text = (node.content ?? [])
      .map((child) => child.text ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, HEADING_MAX);
    if (text !== "") {
      const level = node.attrs?.level;
      found.push({
        kind: "heading",
        text,
        level: typeof level === "number" ? level : 1,
      });
    }
    return;
  }
  // A text block or table row reads as the draft reads it.
  if (TEXT_BLOCKS.has(node.type) || node.type === "tableRow") {
    const kind: BlockKind =
      node.type === "tableRow" ? "row" : inList ? "bullet" : "paragraph";
    for (const text of adfToBlocks({ type: "doc", content: [node] })) {
      found.push({ kind, text });
    }
    return;
  }
  // A part the draft reads nothing from is skipped whole, headings too.
  if (
    node.type !== "doc" &&
    adfToBlocks({ type: "doc", content: [node] }).length === 0
  ) {
    return;
  }
  const list = inList || node.type === "listItem";
  for (const child of node.content ?? []) {
    walk(child, list, found);
  }
}
