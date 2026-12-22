import { afterEach, describe, expect, it, vi } from "vitest";
import { QUERY_KEY_VARIABLE, graphQuery } from "../src/api/graph-query";
import {
  PAGE_CONTEXT_CYPHER,
  PAGE_CONTEXT_PARAMS,
  PAGE_CONTEXT_QUERY,
  loadGraphContext,
  pageAri,
  readGraphResult,
} from "../src/graph/page-context";

const node = (key: string, data: Record<string, unknown>): unknown => ({
  key,
  value: { __typename: "CypherQueryResultNode", id: "x", data },
});

const row = (person: Record<string, unknown>, key = "person"): unknown => ({
  node: { columns: [node(key, person)] },
});

const sam = { __typename: "AtlassianUser", accountId: "a-1", name: "Sam" };
const ana = { __typename: "AtlassianUser", accountId: "a-2", name: "Ana" };

const answer = (edges: unknown[]): unknown => ({
  data: { customQuery: { edges, pageInfo: { hasNextPage: false } } },
});

const QUERY = { key: "key-1", pageAri: "ari:cloud:confluence:c1:page/42" };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the persisted query", () => {
  it("is query A: owners and editors of the page, one person column", () => {
    expect(PAGE_CONTEXT_CYPHER).toBe(
      "MATCH (person:AtlassianUser)-[:atlassian_user_owns_confluence_page|atlassian_user_updated_confluence_page]->(page:ConfluencePage {ari: $pageId}) RETURN DISTINCT person",
    );
    expect(PAGE_CONTEXT_PARAMS).toEqual([
      { name: "pageId", type: "ARI", required: true },
    ]);
  });

  it("asks only for people, no Jira work items or pages", () => {
    expect(PAGE_CONTEXT_QUERY).toContain("AtlassianUser { accountId name }");
    expect(PAGE_CONTEXT_QUERY).not.toContain("JiraWorkItem");
    expect(PAGE_CONTEXT_QUERY).not.toContain("ConfluencePage");
  });
});

describe("reading a Teamwork Graph answer", () => {
  it("is empty for no rows, as the graph answers with HTTP 200", () => {
    expect(readGraphResult(answer([]))).toEqual({ kind: "empty" });
  });

  it("is empty when rows hold no usable person", () => {
    expect(
      readGraphResult(
        answer([
          row({ __typename: "AtlassianUser", accountId: "", name: "No id" }),
          row({ __typename: "JiraWorkItem", key: "PAY-1" }),
          row(sam, "target"),
          { node: { columns: null } },
        ]),
      ),
    ).toEqual({ kind: "empty" });
  });

  it("is an error for GraphQL errors, with their codes", () => {
    expect(
      readGraphResult({
        data: { customQuery: null },
        errors: [
          {
            message: "No persisted query",
            extensions: { code: "QUERY_NOT_FOUND" },
          },
        ],
      }),
    ).toEqual({ kind: "error", reason: "QUERY_NOT_FOUND" });
  });

  it("is an error for a null customQuery or no answer", () => {
    expect(readGraphResult({ data: { customQuery: null } }).kind).toBe("error");
    expect(readGraphResult(undefined).kind).toBe("error");
    expect(readGraphResult({ data: null }).kind).toBe("error");
  });

  it("keeps each person once, in the order found", () => {
    expect(readGraphResult(answer([row(sam), row(ana), row(sam)]))).toEqual({
      kind: "found",
      people: [
        { accountId: "a-1", name: "Sam" },
        { accountId: "a-2", name: "Ana" },
      ],
    });
  });
});

describe("loading Teamwork Graph context", () => {
  it("runs the persisted query by key, never the Cypher, and logs found", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const request = vi.fn(() => Promise.resolve(answer([row(sam)])));
    const context = await loadGraphContext(request, QUERY);
    expect(context).toEqual({
      kind: "found",
      people: [{ accountId: "a-1", name: "Sam" }],
    });
    expect(request).toHaveBeenCalledWith(PAGE_CONTEXT_QUERY, {
      queryKey: "key-1",
      queryParams: { pageId: QUERY.pageAri },
    });
    expect(JSON.stringify(request.mock.calls)).not.toContain("MATCH");
    expect(info).toHaveBeenCalledWith(
      "Teamwork Graph: found 1 page owners or editors",
    );
  });

  it("logs the empty case", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const context = await loadGraphContext(
      () => Promise.resolve(answer([])),
      QUERY,
    );
    expect(context).toEqual({ kind: "empty" });
    expect(info).toHaveBeenCalledWith(
      expect.stringContaining("Teamwork Graph: empty"),
    );
  });

  it("logs a GraphQL error with its code", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const context = await loadGraphContext(
      () =>
        Promise.resolve({
          data: { customQuery: null },
          errors: [{ extensions: { code: "EXECUTION_ERROR" } }],
        }),
      QUERY,
    );
    expect(context).toEqual({ kind: "error", reason: "EXECUTION_ERROR" });
    expect(warn).toHaveBeenCalledWith("Teamwork Graph: error, EXECUTION_ERROR");
  });

  it("turns a thrown request into a logged error", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const context = await loadGraphContext(
      () => Promise.reject(new Error("scope missing")),
      QUERY,
    );
    expect(context.kind).toBe("error");
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Teamwork Graph: error"),
    );
  });

  it("asks nothing without a query key, and logs it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const request = vi.fn();
    const context = await loadGraphContext(request, { ...QUERY, key: null });
    expect(context).toEqual({
      kind: "error",
      reason: "no query key configured",
    });
    expect(request).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      "Teamwork Graph: error, no query key configured",
    );
  });

  it("asks nothing without a page to look up, and logs it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const request = vi.fn();
    const context = await loadGraphContext(request, {
      ...QUERY,
      pageAri: null,
    });
    expect(context).toEqual({ kind: "error", reason: "no page to look up" });
    expect(request).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      "Teamwork Graph: error, no page to look up",
    );
  });
});

describe("the graph query resolver", () => {
  const context = { cloudId: "c1", extension: { content: { id: "42" } } };

  it("gives the key from the app's variable and the page ARI", () => {
    expect(graphQuery(context, { [QUERY_KEY_VARIABLE]: " key-1 " })).toEqual({
      ok: true,
      key: "key-1",
      pageAri: "ari:cloud:confluence:c1:page/42",
    });
  });

  it("gives nulls when the variable or page is missing or odd", () => {
    expect(graphQuery({}, {})).toEqual({ ok: true, key: null, pageAri: null });
    expect(graphQuery(context, { [QUERY_KEY_VARIABLE]: "bad key!" }).key).toBe(
      null,
    );
    expect(pageAri("c1", "../1")).toBeNull();
  });
});
