import { beforeEach, describe, expect, it, vi } from "vitest";
import refunds from "../samples/refunds-service.adf.json";
import { adfToBlocks } from "../src/page/adf-text";
import {
  ConfluenceError,
  FULL_WIDTH_KEYS,
  MAX_SPACES,
  createPage,
  listSpaces,
  rebarMacro,
  textToDoc,
  withTopNode,
} from "../src/page/sample-page";
import { toSentences } from "../src/page/sentences";

const requestConfluence = vi.hoisted(() => vi.fn());
const getAppContext = vi.hoisted(() => vi.fn());

vi.mock("@forge/api", (): object => ({
  asUser: (): object => ({ requestConfluence }),
  getAppContext,
  route: (parts: TemplateStringsArray, ...values: unknown[]): string =>
    parts.reduce((path, part, i) => path + String(values[i - 1]) + part),
}));

const reply = (status: number, body: unknown): object => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
});

const doc = { type: "doc", version: 1, content: [] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const ME = "5b10ac8d82e05b22cc7d4ef5";

describe("listSpaces", () => {
  it("lists current spaces by name, as the user", async () => {
    requestConfluence.mockResolvedValue(
      reply(200, {
        results: [
          { id: "1", key: "ENG", name: "Engineering" },
          { id: 2, key: "BAD" },
        ],
      }),
    );
    await expect(listSpaces(ME)).resolves.toEqual([
      { id: "1", key: "ENG", name: "Engineering" },
    ]);
    expect(requestConfluence).toHaveBeenNthCalledWith(
      1,
      `/wiki/api/v2/spaces?status=current&sort=name&limit=${String(MAX_SPACES)}`,
      expect.anything(),
    );
  });

  it("throws a plain error when Confluence refuses", async () => {
    requestConfluence.mockResolvedValue(reply(500, {}));
    await expect(listSpaces(ME)).rejects.toBeInstanceOf(ConfluenceError);
  });

  it("marks the user's own personal space, not someone else's", async () => {
    requestConfluence.mockResolvedValue(
      reply(200, {
        results: [
          { id: "1", key: "ENG", name: "Engineering", type: "global" },
          {
            id: "2",
            key: "~other",
            name: "Sam Lee",
            type: "personal",
            spaceOwnerId: "other",
          },
          {
            id: "3",
            key: `~${ME}`,
            name: "Alex Rivera",
            type: "personal",
            spaceOwnerId: ME,
          },
        ],
      }),
    );
    await expect(listSpaces(ME)).resolves.toEqual([
      { id: "1", key: "ENG", name: "Engineering" },
      { id: "2", key: "~other", name: "Sam Lee" },
      { id: "3", key: `~${ME}`, name: "Alex Rivera", personal: true },
    ]);
    expect(requestConfluence).toHaveBeenCalledTimes(1);
  });

  it("looks up the personal space by key when the list misses it", async () => {
    requestConfluence
      .mockResolvedValueOnce(
        reply(200, { results: [{ id: "1", key: "ENG", name: "Engineering" }] }),
      )
      .mockResolvedValueOnce(
        reply(200, {
          results: [
            {
              id: "9",
              key: `~${ME}`,
              name: "Alex Rivera",
              type: "personal",
              authorId: ME,
            },
          ],
        }),
      );
    await expect(listSpaces(ME)).resolves.toEqual([
      { id: "9", key: `~${ME}`, name: "Alex Rivera", personal: true },
      { id: "1", key: "ENG", name: "Engineering" },
    ]);
    expect(requestConfluence).toHaveBeenLastCalledWith(
      `/wiki/api/v2/spaces?keys=~${ME}&type=personal&status=current`,
      expect.anything(),
    );
  });

  it("still lists the spaces when the personal space lookup fails", async () => {
    requestConfluence
      .mockResolvedValueOnce(
        reply(200, { results: [{ id: "1", key: "ENG", name: "Engineering" }] }),
      )
      .mockResolvedValueOnce(reply(500, {}));
    await expect(listSpaces(ME)).resolves.toEqual([
      { id: "1", key: "ENG", name: "Engineering" },
    ]);
  });
});

describe("createPage", () => {
  it("creates a published page from the document", async () => {
    requestConfluence.mockResolvedValue(
      reply(200, {
        id: "9001",
        _links: {
          base: "https://example.net/wiki",
          webui: "/spaces/ENG/pages/9001",
        },
      }),
    );
    await expect(createPage("1", "Sample", doc)).resolves.toEqual({
      id: "9001",
      url: "https://example.net/wiki/spaces/ENG/pages/9001",
    });
    const [path, init] = requestConfluence.mock.calls[0] as [
      string,
      { method: string; body: string },
    ];
    expect(path).toBe("/wiki/api/v2/pages");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      spaceId: "1",
      status: "current",
      title: "Sample",
      body: { representation: "atlas_doc_format", value: JSON.stringify(doc) },
    });
  });

  it("makes the new page full width, as the user", async () => {
    requestConfluence.mockResolvedValue(
      reply(200, {
        id: "9001",
        _links: { base: "https://example.net/wiki", webui: "/pages/9001" },
      }),
    );
    await createPage("1", "Sample", doc);
    const properties = requestConfluence.mock.calls.slice(1) as [
      string,
      { method: string; body: string },
    ][];
    expect(properties.map(([path]) => path)).toEqual([
      "/wiki/api/v2/pages/9001/properties",
      "/wiki/api/v2/pages/9001/properties",
    ]);
    expect(
      properties.map(([, init]) => JSON.parse(init.body) as unknown),
    ).toEqual(FULL_WIDTH_KEYS.map((key) => ({ key, value: "full-width" })));
    expect(properties.every(([, init]) => init.method === "POST")).toBe(true);
  });

  it("still returns the page when Confluence refuses the width", async () => {
    requestConfluence
      .mockResolvedValueOnce(
        reply(200, {
          id: "9001",
          _links: { base: "https://example.net/wiki", webui: "/pages/9001" },
        }),
      )
      .mockResolvedValueOnce(reply(403, {}))
      .mockRejectedValueOnce(new Error("network"));
    await expect(createPage("1", "Sample", doc)).resolves.toEqual({
      id: "9001",
      url: "https://example.net/wiki/pages/9001",
    });
  });

  it("says when the space already has the sample", async () => {
    requestConfluence.mockResolvedValue(
      reply(400, {
        errors: [{ title: "A page with this title already exists" }],
      }),
    );
    await expect(createPage("1", "Sample", doc)).rejects.toThrow(
      'That space already has a page called "Sample".',
    );
  });

  it("says when the user can't add pages to the space", async () => {
    requestConfluence.mockResolvedValue(reply(403, {}));
    await expect(createPage("1", "Sample", doc)).rejects.toThrow(
      "You can't add pages to that space.",
    );
  });
});

describe("createPage with a fallback", () => {
  const plain = { type: "doc", version: 1, content: [{ type: "rule" }] };
  const created = reply(200, {
    id: "9001",
    _links: { base: "https://example.net/wiki", webui: "/pages/9001" },
  });

  it("tries the plain body once when Confluence refuses the first", async () => {
    requestConfluence
      .mockResolvedValueOnce(reply(400, { errors: [{ title: "Bad ADF" }] }))
      .mockResolvedValueOnce(created);
    await expect(createPage("1", "Sample", doc, plain)).resolves.toEqual({
      id: "9001",
      url: "https://example.net/wiki/pages/9001",
      fellBack: true,
    });
    const [, init] = requestConfluence.mock.calls[1] as [
      string,
      { body: string },
    ];
    expect(JSON.parse(init.body)).toMatchObject({
      body: { value: JSON.stringify(plain) },
    });
  });

  it("doesn't retry when the title is taken", async () => {
    requestConfluence.mockResolvedValue(
      reply(400, {
        errors: [{ title: "A page with this title already exists" }],
      }),
    );
    await expect(createPage("1", "Sample", doc, plain)).rejects.toThrow(
      "already has a page",
    );
    expect(requestConfluence).toHaveBeenCalledTimes(1);
  });
});

describe("rebarMacro", () => {
  it("keys the macro to the app and environment it runs in", () => {
    getAppContext.mockReturnValue({
      appAri: { appId: "app-1" },
      environmentAri: { environmentId: "env-2" },
    });
    const node = rebarMacro();
    expect(node).toMatchObject({
      type: "extension",
      attrs: {
        extensionType: "com.atlassian.ecosystem",
        extensionKey: "app-1/env-2/static/rebar-threat-model",
        parameters: {
          extensionId:
            "ari:cloud:ecosystem::extension/app-1/env-2/static/rebar-threat-model",
          extensionTitle: "Rebar threat model",
        },
      },
    });
  });

  it("puts one macro in the created body", async () => {
    getAppContext.mockReturnValue({
      appAri: { appId: "app-1" },
      environmentAri: { environmentId: "env-2" },
    });
    requestConfluence.mockResolvedValue(
      reply(200, {
        id: "9001",
        _links: { base: "https://example.net/wiki", webui: "/pages/9001" },
      }),
    );
    const macro = rebarMacro();
    expect(macro).not.toBeNull();
    if (macro === null) return;
    await createPage("1", "Sample", withTopNode(refunds, macro), refunds);
    const [, init] = requestConfluence.mock.calls[0] as [
      string,
      { body: string },
    ];
    const sent = JSON.parse(
      (JSON.parse(init.body) as { body: { value: string } }).body.value,
    ) as { content: { type: string }[] };
    expect(sent.content.filter(({ type }) => type === "extension")).toEqual([
      macro,
    ]);
    expect(sent.content[0]).toEqual(macro);
  });

  it.each([
    [{ appAri: { appId: "app-1" }, environmentAri: { environmentId: "" } }],
    [{ appAri: { appId: "app-1" }, environmentAri: {} }],
    [{ appAri: {}, environmentAri: { environmentId: "env-2" } }],
  ])("gives no macro without an app or environment id: %j", (context) => {
    getAppContext.mockReturnValue(context);
    expect(rebarMacro()).toBeNull();
  });

  it("gives no macro when the context can't be read", () => {
    getAppContext.mockImplementation(() => {
      throw new Error("not in Forge");
    });
    expect(rebarMacro()).toBeNull();
  });

  it("leaves the refunds sample's sentences as they were", () => {
    getAppContext.mockReturnValue({
      appAri: { appId: "app-1" },
      environmentAri: { environmentId: "env-2" },
    });
    const macro = rebarMacro();
    if (macro === null) throw new Error("no macro");
    const before = toSentences(adfToBlocks(refunds));
    const after = toSentences(adfToBlocks(withTopNode(refunds, macro)));
    expect(after).toEqual(before);
    expect(after.map(({ text }) => text)).toContain(
      "Any support agent can approve a pending refund from the admin screen, including one they created.",
    );
  });
});

describe("textToDoc", () => {
  it("makes one paragraph per blank-line block", () => {
    expect(textToDoc("a\r\nb\r\n\r\nc").content).toEqual([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "a" },
          { type: "hardBreak" },
          { type: "text", text: "b" },
        ],
      },
      { type: "paragraph", content: [{ type: "text", text: "c" }] },
    ]);
  });

  it("makes nothing from blank text", () => {
    expect(textToDoc(" \n\n  ").content).toEqual([]);
  });
});
