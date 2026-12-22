import { describe, expect, it } from "vitest";
import { applyRules } from "../src/draft/rule-pack";
import { adfToBlocks, type AdfNode } from "../src/page/adf-text";
import { toSentences } from "../src/page/sentences";

const text = (value: string): AdfNode => ({ type: "text", text: value });
const paragraph = (...content: AdfNode[]): AdfNode => ({
  type: "paragraph",
  content,
});
const doc = (...content: AdfNode[]): AdfNode => ({ type: "doc", content });
const cell = (type: string, value: string): AdfNode => ({
  type,
  content: [paragraph(text(value))],
});

describe("adfToBlocks", () => {
  it("returns one block per paragraph and list item", () => {
    const blocks = adfToBlocks(
      doc(paragraph(text("First.")), {
        type: "bulletList",
        content: [
          { type: "listItem", content: [paragraph(text("One."))] },
          { type: "listItem", content: [paragraph(text("Two."))] },
        ],
      }),
    );
    expect(blocks).toEqual(["First.", "One.", "Two."]);
  });

  it("joins a two-cell table row as name and description", () => {
    const blocks = adfToBlocks(
      doc({
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [cell("tableHeader", "Part"), cell("tableHeader", "Job")],
          },
          {
            type: "tableRow",
            content: [
              cell("tableCell", "Refunds API"),
              cell("tableCell", "Takes refund requests."),
            ],
          },
        ],
      }),
    );
    expect(blocks).toEqual(["Refunds API: Takes refund requests."]);
  });

  it("joins wider rows with semicolons", () => {
    const blocks = adfToBlocks(
      doc({
        type: "tableRow",
        content: [
          cell("tableCell", "A"),
          cell("tableCell", "B"),
          cell("tableCell", "C"),
        ],
      }),
    );
    expect(blocks).toEqual(["A; B; C."]);
  });

  it("leaves out headings, code and macros", () => {
    const blocks = adfToBlocks(
      doc(
        { type: "heading", content: [text("Summary")] },
        { type: "codeBlock", content: [text("rm -rf /")] },
        { type: "extension", attrs: { extensionKey: "rebar" } },
        paragraph(text("Kept.")),
      ),
    );
    expect(blocks).toEqual(["Kept."]);
  });

  it("reads mentions and status text, and collapses whitespace", () => {
    const blocks = adfToBlocks(
      doc(
        paragraph(
          { type: "mention", attrs: { text: "@Sam" } },
          text("  owns   it, "),
          { type: "status", attrs: { text: "DRAFT" } },
        ),
      ),
    );
    expect(blocks).toEqual(["@Sam owns it, DRAFT"]);
  });

  it("starts a new block at a hard break", () => {
    const blocks = adfToBlocks(
      doc(
        paragraph(
          text("Owner: payments"),
          { type: "hardBreak" },
          text("Status: draft"),
        ),
      ),
    );
    expect(blocks).toEqual(["Owner: payments", "Status: draft"]);
  });

  it("keeps the text inside macros with a body", () => {
    const blocks = adfToBlocks(
      doc({
        type: "bodiedExtension",
        attrs: { extensionKey: "panel" },
        content: [paragraph(text("Inside a panel."))],
      }),
    );
    expect(blocks).toEqual(["Inside a panel."]);
  });

  it("drops empty paragraphs", () => {
    expect(adfToBlocks(doc(paragraph(), paragraph(text("  "))))).toEqual([]);
  });

  it("leaves out template placeholder text", () => {
    const blocks = adfToBlocks(
      doc(
        paragraph(text("The API serves the app."), {
          type: "placeholder",
          attrs: { text: " Each caller has a rate limit." },
        }),
      ),
    );
    expect(blocks).toEqual(["The API serves the app."]);
  });

  it("leaves out the body of a hidden excerpt", () => {
    const blocks = adfToBlocks(
      doc(
        hiddenExcerpt("Each caller has a rate limit."),
        paragraph(text("Kept.")),
      ),
    );
    expect(blocks).toEqual(["Kept."]);
  });

  it("keeps the body of an excerpt that is shown", () => {
    const blocks = adfToBlocks(
      doc({
        type: "bodiedExtension",
        attrs: {
          extensionKey: "excerpt",
          parameters: { macroParams: { hidden: { value: "false" } } },
        },
        content: [paragraph(text("Shown summary."))],
      }),
    );
    expect(blocks).toEqual(["Shown summary."]);
  });

  it("lets the rate-limit rule fire when only hidden text names the control", () => {
    const blocks = adfToBlocks(
      doc(
        paragraph(
          text(
            "The Orders API is public, so the app calls the endpoint directly.",
          ),
        ),
        paragraph({
          type: "placeholder",
          attrs: { text: "Each caller has a rate limit." },
        }),
        hiddenExcerpt("Each caller has a rate limit."),
      ),
    );
    expect(blocks).toEqual([
      "The Orders API is public, so the app calls the endpoint directly.",
    ]);
    expect(applyRules(toSentences(blocks)).map(({ id }) => id)).toEqual([
      "public-endpoint-rate-limit",
    ]);
  });
});

function hiddenExcerpt(value: string): AdfNode {
  return {
    type: "bodiedExtension",
    attrs: {
      extensionKey: "excerpt",
      parameters: { macroParams: { hidden: { value: "true" } } },
    },
    content: [paragraph(text(value))],
  };
}
