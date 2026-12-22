import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PageReadError,
  parsePage,
  readAccess,
  readLocation,
  readPage,
} from "../src/page/read-page";

const requestConfluence = vi.hoisted(() => vi.fn());

vi.mock("@forge/api", (): object => ({
  asUser: (): object => ({ requestConfluence }),
  route: (parts: TemplateStringsArray, ...values: unknown[]): string =>
    parts.reduce((path, part, i) => path + String(values[i - 1]) + part),
}));

const body = (value: unknown): unknown => ({
  title: "Design",
  version: { number: 3 },
  body: { atlas_doc_format: { value } },
});

describe("parsePage", () => {
  it("parses the title, version and ADF body", () => {
    const page = parsePage(body(JSON.stringify({ type: "doc", content: [] })));
    expect(page).toEqual({
      title: "Design",
      version: 3,
      doc: { type: "doc", content: [] },
    });
  });

  it.each([
    ["no body", { title: "Design", version: { number: 1 } }],
    ["no title", { version: { number: 1 }, body: {} }],
    ["null", null],
  ])("rejects a response with %s", (_, data) => {
    expect(() => parsePage(data)).toThrow(PageReadError);
  });

  it("rejects a body that isn't JSON", () => {
    expect(() => parsePage(body("<p>storage format</p>"))).toThrow(
      PageReadError,
    );
  });

  it("rejects JSON that isn't an ADF node", () => {
    expect(() => parsePage(body("[1, 2]"))).toThrow(PageReadError);
  });
});

describe("readPage", () => {
  const adf = JSON.stringify({ type: "doc", content: [] });

  beforeEach(() => {
    requestConfluence.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it.each([
    ["page", "/wiki/api/v2/pages/42?body-format=atlas_doc_format"],
    ["blogpost", "/wiki/api/v2/blogposts/42?body-format=atlas_doc_format"],
  ] as const)("reads a %s from its own route", async (type, path) => {
    requestConfluence.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(body(adf)),
    });
    await expect(readPage(type, "42")).resolves.toMatchObject({ version: 3 });
    expect(requestConfluence).toHaveBeenCalledWith(path, expect.anything());
  });

  it.each([
    [401, "sign in"],
    [403, "permission"],
    [404, "couldn't be found"],
    [500, "Try again"],
  ])("turns a %i into a message for the user", async (status, phrase) => {
    requestConfluence.mockResolvedValue({ ok: false, status });
    await expect(readPage("page", "42")).rejects.toThrow(phrase);
    await expect(readPage("page", "42")).rejects.toMatchObject({
      name: "PageReadError",
      status,
    });
  });

  it("turns a body that isn't JSON into a PageReadError", async () => {
    requestConfluence.mockResolvedValue({
      ok: true,
      json: () => Promise.reject(new SyntaxError("Unexpected token")),
    });
    await expect(readPage("page", "42")).rejects.toBeInstanceOf(PageReadError);
  });
});

describe("readAccess", () => {
  const replyWith = (data: unknown): void => {
    requestConfluence.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(data),
    });
  };

  beforeEach(() => {
    requestConfluence.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it.each([
    ["page", "/wiki/api/v2/pages/42/operations"],
    ["blogpost", "/wiki/api/v2/blogposts/42/operations"],
  ] as const)("asks for the operations on a %s", async (type, path) => {
    replyWith({ operations: [{ operation: "read", targetType: type }] });
    await readAccess(type, "42");
    expect(requestConfluence).toHaveBeenCalledWith(path, expect.anything());
  });

  it("allows editing when the user may update the page", async () => {
    replyWith({
      operations: [
        { operation: "read", targetType: "page" },
        { operation: "update", targetType: "page" },
      ],
    });
    await expect(readAccess("page", "42")).resolves.toEqual({ canEdit: true });
  });

  it("refuses editing when the update is for something else", async () => {
    replyWith({ operations: [{ operation: "update", targetType: "space" }] });
    await expect(readAccess("page", "42")).resolves.toEqual({
      canEdit: false,
    });
  });

  it("refuses editing when the user may only read", async () => {
    replyWith({ operations: [{ operation: "read", targetType: "page" }] });
    await expect(readAccess("page", "42")).resolves.toEqual({
      canEdit: false,
    });
  });

  it.each([null, {}, { operations: "update" }])(
    "rejects an unexpected reply: %j",
    async (data) => {
      replyWith(data);
      await expect(readAccess("page", "42")).rejects.toBeInstanceOf(
        PageReadError,
      );
    },
  );

  it("turns a 404 into a message for the user", async () => {
    requestConfluence.mockResolvedValue({ ok: false, status: 404 });
    await expect(readAccess("page", "42")).rejects.toThrow("couldn't be found");
  });
});

describe("readLocation", () => {
  const ok = (body: unknown): object => ({
    ok: true,
    status: 200,
    json: () => Promise.resolve(body),
  });

  it("joins the base and web address", async () => {
    requestConfluence.mockResolvedValue(
      ok({
        title: "Design",
        _links: {
          base: "https://example.net/wiki",
          webui: "/spaces/X/pages/1",
        },
      }),
    );
    await expect(readLocation("page", "1")).resolves.toEqual({
      title: "Design",
      url: "https://example.net/wiki/spaces/X/pages/1",
    });
  });

  it.each([
    { title: "Design" },
    { title: "Design", _links: { base: "http://example.net", webui: "/x" } },
    { title: "Design", _links: { base: "https://example.net", webui: "x" } },
    { _links: { base: "https://example.net", webui: "/x" } },
  ])("gives no link for a reply it can't trust: %j", async (body) => {
    requestConfluence.mockResolvedValue(ok(body));
    await expect(readLocation("page", "1")).resolves.toBeNull();
  });
});
