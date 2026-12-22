/**
 * Turns an Atlassian Document Format (ADF) body into plain text blocks, one
 * per paragraph line, list item or table row. Headings, code and most macros
 * are left out, because they are not statements about the design. Macros
 * with a body, such as panels, keep their text.
 */

export interface AdfNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
}

const SKIPPED = new Set([
  "heading",
  "codeBlock",
  "extension",
  "inlineExtension",
  "mediaSingle",
  "mediaGroup",
  "rule",
]);

const TEXT_BLOCKS = new Set(["paragraph", "taskItem", "decisionItem"]);

/**
 * Inline nodes whose visible text lives in `attrs.text`. A template
 * placeholder is left out: readers of the published page don't see it.
 */
const ATTR_TEXT = new Set(["mention", "status"]);

/** Marks a hard break, which ends a line the way a new paragraph does. */
const LINE_BREAK = "\n";

const CELL_JOINER = ": ";
const MANY_CELL_JOINER = "; ";

/**
 * Collects the text blocks of a document in reading order.
 *
 * @param doc The parsed ADF document.
 * @returns Non-empty text blocks with whitespace collapsed.
 */
export function adfToBlocks(doc: AdfNode): string[] {
  const blocks: string[] = [];
  walkBlocks(doc, blocks);
  return blocks.map(clean).filter((block) => block.length > 0);
}

/** The heading of the section Rebar writes onto the page. */
export const SECTION_TITLE = "Security review";

/**
 * The text of the status lozenge that marks the section as Rebar's own.
 * A status node's `text` is a required attribute that readers see, so
 * Confluence keeps it on save; its optional `localId` is auto-generated,
 * so it is not relied on.
 */
export const SECTION_MARK = "Rebar record";

/**
 * Whether a node is the Security review section Rebar wrote onto the
 * page: a panel with a paragraph that holds Rebar's status lozenge, or a
 * section in the exact shape Rebar wrote before the lozenge existed. Its
 * text is left out of the page text, so recording a review never changes
 * the text the threat model was drafted from. A panel a person wrote, even
 * one headed "Security review", has no lozenge: it is never replaced, and
 * its text still counts as design text.
 *
 * shortcut: a person who deletes the lozenge or unwraps the panel gets a
 * second section on the next record, and the old one counts as design
 * text. That loses nothing; revisit if people start doing it.
 *
 * @param node Any page node.
 * @returns True for Rebar's section.
 */
export function isReviewSection(node: AdfNode): boolean {
  return (
    node.type === "panel" &&
    ((node.content ?? []).some(
      (child) =>
        child.type === "paragraph" && (child.content ?? []).some(isSectionMark),
    ) ||
      isLegacySection(node))
  );
}

/** The fixed lines of a section written before the lozenge existed. */
const LEGACY_RECORDED = /^Recorded on \d{4}-\d{2}-\d{2} \(UTC\) by $/;
const LEGACY_REPLACES =
  ". Recording again from the Rebar macro replaces this section.";
const LEGACY_ACCEPTED =
  /^.+ \((?:Low|Medium|High|Critical)\): (?:no story yet|in Jira|[A-Z][A-Z0-9_]*-\d+)$/s;
const LEGACY_DISMISSED =
  /^.+: (?:not applicable|already handled|accepted risk|duplicate|no reason given)$/s;
const LEGACY_STORY_HREF = /^https:\/\/[^/?#]+\/issues\/\?jql=id%20%3D%20\d+$/;

/**
 * Whether a panel is a section Rebar wrote before PR #52 added the
 * lozenge (commit 466aca0), so recording again replaces it instead of
 * adding a second one. Only that generator's exact shape counts: a note
 * panel of six blocks, the heading, the "Recorded on ... by @person"
 * line with its fixed wording, and the two counted lists whose items
 * read as that code wrote them. A person's panel under the same heading,
 * with any wording of their own, does not match and is kept.
 *
 * Text nodes are joined before matching, since an editor save may merge
 * neighbouring text nodes; the only marks allowed are the bold labels
 * and story links in the address form Rebar builds.
 */
function isLegacySection(node: AdfNode): boolean {
  const [title, recorded, acceptedLabel, accepted, dismissedLabel, dismissed] =
    node.content ?? [];
  return (
    node.attrs?.panelType === "note" &&
    node.content?.length === 6 &&
    title?.type === "heading" &&
    title.attrs?.level === 2 &&
    plainText(title) === SECTION_TITLE &&
    isLegacyRecorded(recorded) &&
    isLegacyList(acceptedLabel, accepted, "Accepted risks", LEGACY_ACCEPTED) &&
    isLegacyList(dismissedLabel, dismissed, "Dismissed risks", LEGACY_DISMISSED)
  );
}

function isLegacyRecorded(node: AdfNode | undefined): boolean {
  const [before, mention, after, ...rest] = node?.content ?? [];
  return (
    node?.type === "paragraph" &&
    rest.length === 0 &&
    before?.type === "text" &&
    marksOf(before).length === 0 &&
    LEGACY_RECORDED.test(before.text ?? "") &&
    mention?.type === "mention" &&
    typeof mention.attrs?.id === "string" &&
    after?.type === "text" &&
    marksOf(after).length === 0 &&
    after.text === LEGACY_REPLACES
  );
}

function isLegacyList(
  label: AdfNode | undefined,
  body: AdfNode | undefined,
  name: string,
  item: RegExp,
): boolean {
  const count = new RegExp(`^${name} \\((\\d+)\\)$`).exec(
    label?.type === "paragraph" ? plainText(label, true) : "",
  );
  if (count === null || body === undefined) {
    return false;
  }
  const expected = Number(count[1]);
  if (expected === 0) {
    return body.type === "paragraph" && plainText(body) === "None.";
  }
  const items = body.content ?? [];
  return (
    body.type === "bulletList" &&
    items.length === expected &&
    items.every((entry) => {
      const [paragraph, ...rest] = entry.content ?? [];
      return (
        entry.type === "listItem" &&
        rest.length === 0 &&
        paragraph?.type === "paragraph" &&
        item.test(plainText(paragraph, false, true))
      );
    })
  );
}

/**
 * The joined text of a block's text nodes, or "" when it holds anything
 * else or a mark the old generator never wrote.
 */
function plainText(node: AdfNode, strong = false, links = false): string {
  const parts = node.content ?? [];
  const ok = parts.every((part) => {
    if (part.type !== "text") {
      return false;
    }
    return marksOf(part).every(
      (mark) =>
        (strong && mark.type === "strong") ||
        (links &&
          mark.type === "link" &&
          typeof mark.attrs?.href === "string" &&
          LEGACY_STORY_HREF.test(mark.attrs.href)),
    );
  });
  return ok ? parts.map((part) => part.text ?? "").join("") : "";
}

function marksOf(node: AdfNode): AdfNode[] {
  const { marks } = node as { marks?: unknown };
  return Array.isArray(marks) ? (marks as AdfNode[]) : [];
}

function isSectionMark(node: AdfNode): boolean {
  const text = node.attrs?.text;
  return (
    node.type === "status" &&
    typeof text === "string" &&
    text.trim().toLowerCase() === SECTION_MARK.toLowerCase()
  );
}

/**
 * The lozenge that marks Rebar's section.
 *
 * @returns A status node.
 */
export function sectionMark(): AdfNode {
  return { type: "status", attrs: { text: SECTION_MARK, color: "neutral" } };
}

function walkBlocks(node: AdfNode, blocks: string[]): void {
  if (
    SKIPPED.has(node.type) ||
    isHiddenExcerpt(node) ||
    isReviewSection(node)
  ) {
    return;
  }
  if (TEXT_BLOCKS.has(node.type)) {
    blocks.push(...inlineText(node).split(LINE_BREAK));
    return;
  }
  if (node.type === "tableRow") {
    if (!isHeaderRow(node)) {
      blocks.push(rowText(node));
    }
    return;
  }
  for (const child of node.content ?? []) {
    walkBlocks(child, blocks);
  }
}

/**
 * Whether a node is an Excerpt macro set to hide its body on the page.
 * Text a reader can't see must not switch off a rule or steer the AI.
 *
 * shortcut: the hidden flag's ADF shape (`parameters.macroParams.hidden`)
 * is assumed, not read from a live page; check it on one and adjust.
 */
function isHiddenExcerpt(node: AdfNode): boolean {
  if (
    node.type !== "bodiedExtension" ||
    node.attrs?.extensionKey !== "excerpt"
  ) {
    return false;
  }
  const parameters = node.attrs.parameters as
    { macroParams?: { hidden?: { value?: unknown } } } | undefined;
  return parameters?.macroParams?.hidden?.value === "true";
}

function isHeaderRow(row: AdfNode): boolean {
  const cells = row.content ?? [];
  return cells.length > 0 && cells.every((cell) => cell.type === "tableHeader");
}

function rowText(row: AdfNode): string {
  const cells = (row.content ?? []).map((cell) => {
    const parts: string[] = [];
    walkBlocks(cell, parts);
    return clean(parts.map(endSentence).join(" ")).replace(/\.$/, "");
  });
  const filled = cells.filter((cell) => cell.length > 0);
  const joiner = filled.length === 2 ? CELL_JOINER : MANY_CELL_JOINER;
  return filled.length > 0 ? endSentence(filled.join(joiner)) : "";
}

function inlineText(node: AdfNode): string {
  if (node.type === "text") {
    return node.text ?? "";
  }
  if (node.type === "hardBreak") {
    return LINE_BREAK;
  }
  if (ATTR_TEXT.has(node.type)) {
    const text = node.attrs?.text;
    return typeof text === "string" ? text : "";
  }
  return (node.content ?? []).map(inlineText).join("");
}

function endSentence(text: string): string {
  const trimmed = text.trim();
  return /[.!?:]$/.test(trimmed) || trimmed.length === 0
    ? trimmed
    : `${trimmed}.`;
}

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Nodes that hold a picture: an upload, or a diagram app's macro. */
const IMAGE_NODES = new Set(["media", "mediaInline"]);
const MACROS = new Set(["extension", "inlineExtension", "bodiedExtension"]);
const DIAGRAM_MACRO = /draw\.?io|gliffy|lucid|diagram|mermaid|plantuml/i;

/**
 * Counts the pictures in a document: uploaded images and diagram macros
 * such as draw.io or Gliffy. Rebar can't read either.
 *
 * shortcut: diagram macros are matched by their extension key, so an
 * unknown diagram app counts as no picture; add its key when one turns up.
 *
 * @param doc The parsed ADF document.
 * @returns How many pictures the page shows.
 */
export function countImages(doc: AdfNode): number {
  const key = doc.attrs?.extensionKey;
  const own =
    IMAGE_NODES.has(doc.type) ||
    (MACROS.has(doc.type) && typeof key === "string" && DIAGRAM_MACRO.test(key))
      ? 1
      : 0;
  return (doc.content ?? []).reduce(
    (total, child) => total + countImages(child),
    own,
  );
}
