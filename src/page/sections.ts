import { adfToBlocks, type AdfNode } from "./adf-text";
import { toSentences } from "./sentences";

/** A part of the page under one heading, by its sentence ids. */
export interface PageSection {
  /** The heading text, or null for the text before the first heading. */
  heading: string | null;
  /** The first and last sentence ids, such as `s12` and `s30`. */
  from: string;
  to: string;
  /** How many sentences it holds. */
  sentences: number;
}

/**
 * Splits a page into sections at its headings, numbering sentences the
 * same way a draft does, so a section's ids match the saved sentences of
 * the same page version. Sections with no text are left out.
 *
 * shortcut: only headings at the top level of the page split it; a
 * heading inside a layout or panel stays in the section around it.
 * Walk nested headings too if real pages put them there.
 *
 * @param doc The parsed ADF document.
 * @returns The sections in page order.
 */
export function pageSections(doc: AdfNode): PageSection[] {
  const groups: { heading: string | null; nodes: AdfNode[] }[] = [
    { heading: null, nodes: [] },
  ];
  for (const node of doc.content ?? []) {
    if (node.type === "heading") {
      groups.push({ heading: headingText(node), nodes: [] });
    } else {
      groups.at(-1)?.nodes.push(node);
    }
  }
  const sections: PageSection[] = [];
  let next = 1;
  for (const { heading, nodes } of groups) {
    const count = toSentences(
      adfToBlocks({ type: "doc", content: nodes }),
    ).length;
    if (count > 0) {
      sections.push({
        heading,
        from: `s${String(next)}`,
        to: `s${String(next + count - 1)}`,
        sentences: count,
      });
    }
    next += count;
  }
  return sections;
}

function headingText(node: AdfNode): string {
  const text = (node.content ?? [])
    .map((child) => child.text ?? "")
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return text === "" ? "Untitled section" : text.slice(0, 120);
}
