import { describe, expect, it, vi } from "vitest";
import refunds from "../samples/refunds-service.adf.json";
import { draftFromPage } from "../src/api/draft-threats";
import type { Stride } from "../src/api/types";
import type { AdfNode } from "../src/page/adf-text";

vi.mock("../src/draft/ai-job", () => ({ queueAiPass: vi.fn() }));

const refundsPage = {
  title: "Refunds service: design",
  version: 1,
  doc: refunds as AdfNode,
};

const paragraphs = (...texts: string[]): AdfNode => ({
  type: "doc",
  content: texts.map((text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })),
});

describe("draftFromPage on the refunds sample", () => {
  const draft = draftFromPage(refundsPage);
  const quoteOf = (sid: string): string =>
    draft.sentences.find((sentence) => sentence.sid === sid)?.text ?? "";

  // The six threats the architecture doc says the sample must always yield,
  // each with a phrase from the sentence that must be cited for it.
  const mustFind: [Stride, string, string][] = [
    ["T", "client-amount-tampering", "calls POST /refunds"],
    ["S", "inbound-callback-spoofing", "/refunds/callback"],
    ["R", "admin-action-audit", "admin screen"],
    ["D", "public-endpoint-rate-limit", "The Refunds API is public"],
    ["E", "self-approval", "including one they created"],
    ["I", "sensitive-data-at-rest", "full card details"],
  ];

  it.each(mustFind)("finds %s %s", (stride, id, phrase) => {
    const threat = draft.threats.find((candidate) => candidate.id === id);
    expect(threat?.stride).toBe(stride);
    expect(threat?.source.map(quoteOf).some((q) => q.includes(phrase))).toBe(
      true,
    );
  });

  it("finds nothing beyond the six", () => {
    expect(draft.threats).toHaveLength(mustFind.length);
  });

  it("cites only sentences that exist", () => {
    const sids = new Set(draft.sentences.map(({ sid }) => sid));
    for (const threat of draft.threats) {
      expect(threat.source.length).toBeGreaterThan(0);
      expect(threat.source.every((sid) => sids.has(sid))).toBe(true);
    }
  });

  it("has no notes for a full design page", () => {
    expect(draft.notes).toEqual([]);
  });
});

describe("draftFromPage notes", () => {
  it("warns about a short page", () => {
    const draft = draftFromPage({
      title: "Short",
      version: 1,
      doc: paragraphs("A tiny page."),
    });
    expect(draft.notes).toHaveLength(1);
    expect(draft.notes[0]).toMatch(/^Short pages/);
  });

  it("explains a page with no text", () => {
    const draft = draftFromPage({
      title: "Empty",
      version: 1,
      doc: paragraphs(),
    });
    expect(draft.sentences).toEqual([]);
    expect(draft.notes[0]).toMatch(/reads the text/);
  });

  const diagram = (...texts: string[]): AdfNode => ({
    type: "doc",
    content: [
      ...(paragraphs(...texts).content ?? []),
      {
        type: "mediaSingle",
        content: [{ type: "media", attrs: { id: "img-1", type: "file" } }],
      },
    ],
  });

  it("explains a page that is mostly a diagram image", () => {
    const draft = draftFromPage({
      title: "Diagram",
      version: 1,
      doc: diagram("See the diagram below."),
    });
    expect(draft.notes).toHaveLength(1);
    expect(draft.notes[0]).toMatch(/mostly a diagram.*reads text/);
  });

  it("counts a draw.io macro as a diagram", () => {
    const draft = draftFromPage({
      title: "Diagram",
      version: 1,
      doc: {
        type: "doc",
        content: [
          {
            type: "extension",
            attrs: { extensionKey: "drawio", extensionType: "com.mxgraph" },
          },
        ],
      },
    });
    expect(draft.notes).toHaveLength(1);
    expect(draft.notes[0]).toMatch(/mostly a diagram/);
  });

  it("gives no diagram note when the page has plenty of text", () => {
    const draft = draftFromPage({
      title: "Refunds",
      version: 1,
      doc: {
        type: "doc",
        content: [
          ...((refunds as AdfNode).content ?? []),
          ...(diagram().content ?? []),
        ],
      },
    });
    expect(draft.notes).toEqual([]);
  });

  it("drafts a page not in English with a note that results may be weaker", () => {
    const draft = draftFromPage({
      title: "Reembolsos",
      version: 1,
      doc: paragraphs(
        "El servicio de reembolsos recibe solicitudes desde la aplicación móvil.",
        "Cada solicitud llega por una API pública y se guarda en la base de datos.",
        "Un administrador aprueba los reembolsos grandes desde una pantalla interna.",
      ),
    });
    expect(draft.sentences).toHaveLength(3);
    expect(draft.notes.at(-1)).toMatch(/English.*draft ran.*weaker/);
  });

  it("flags a page in another script", () => {
    const draft = draftFromPage({
      title: "返金",
      version: 1,
      doc: paragraphs(
        "返金サービスはモバイルアプリから依頼を受け取ります。各依頼は公開APIで届き、データベースに保存されます。管理者は社内画面から大きな返金を承認します。",
      ),
    });
    expect(draft.notes.at(-1)).toMatch(/English/);
  });
});
