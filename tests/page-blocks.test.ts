import { describe, expect, it } from "vitest";
import eventPipeline from "../docs/evidence/sample-event-pipeline.adf.json";
import fileSharing from "../docs/evidence/sample-file-sharing.adf.json";
import kep277 from "../docs/evidence/sample-kep-277.adf.json";
import sso from "../docs/evidence/sample-sso.adf.json";
import rebar from "../samples/rebar.adf.json";
import refunds from "../samples/refunds-service.adf.json";
import { adfToBlocks, sectionMark, type AdfNode } from "../src/page/adf-text";
import { pageBlocks } from "../src/page/page-blocks";
import { toSentences } from "../src/page/sentences";

const text = (value: string): AdfNode => ({ type: "text", text: value });
const paragraph = (...parts: AdfNode[]): AdfNode => ({
  type: "paragraph",
  content: parts,
});
const heading = (level: number, value: string): AdfNode => ({
  type: "heading",
  attrs: { level },
  content: [text(value)],
});
const doc = (...content: AdfNode[]): AdfNode => ({ type: "doc", content });

describe("pageBlocks", () => {
  it("rebuilds headings, paragraphs, bullets and rows with their sentence ids", () => {
    const blocks = pageBlocks(
      doc(
        heading(1, "Overview"),
        paragraph(text("The API is public. It takes refunds.")),
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [paragraph(text("Agents sign in."))] },
            { type: "listItem", content: [paragraph(text("Admins approve."))] },
          ],
        },
        heading(3, "Data"),
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                { type: "tableHeader", content: [paragraph(text("Store"))] },
                { type: "tableHeader", content: [paragraph(text("Holds"))] },
              ],
            },
            {
              type: "tableRow",
              content: [
                { type: "tableCell", content: [paragraph(text("Database"))] },
                { type: "tableCell", content: [paragraph(text("Cards"))] },
              ],
            },
          ],
        },
      ),
    );
    expect(blocks).toEqual([
      { kind: "heading", text: "Overview", level: 1, sids: [] },
      { kind: "paragraph", sids: ["s1", "s2"] },
      { kind: "bullet", sids: ["s3"] },
      { kind: "bullet", sids: ["s4"] },
      { kind: "heading", text: "Data", level: 3, sids: [] },
      { kind: "row", sids: ["s5"] },
    ]);
  });

  it("splits a hard break into two blocks, as a draft does", () => {
    expect(
      pageBlocks(
        doc(
          paragraph(text("First line."), { type: "hardBreak" }, text("Two.")),
        ),
      ),
    ).toEqual([
      { kind: "paragraph", sids: ["s1"] },
      { kind: "paragraph", sids: ["s2"] },
    ]);
  });

  it("skips Rebar's own Security review section, its heading too", () => {
    const blocks = pageBlocks(
      doc(paragraph(text("The design.")), {
        type: "panel",
        attrs: { panelType: "note" },
        content: [
          heading(2, "Security review"),
          paragraph(sectionMark(), text(" Recorded.")),
        ],
      }),
    );
    expect(blocks).toEqual([{ kind: "paragraph", sids: ["s1"] }]);
  });

  it.each([
    ["refunds", refunds],
    ["rebar", rebar],
    ["event pipeline", eventPipeline],
    ["file sharing", fileSharing],
    ["KEP-277", kep277],
    ["SSO", sso],
  ])(
    "numbers the %s sample's sentences exactly as a draft does",
    (_, sample) => {
      const page = sample as AdfNode;
      const blocks = pageBlocks(page);
      expect(blocks).not.toBeNull();
      expect((blocks ?? []).flatMap(({ sids }) => sids)).toEqual(
        toSentences(adfToBlocks(page)).map(({ sid }) => sid),
      );
    },
  );
});
