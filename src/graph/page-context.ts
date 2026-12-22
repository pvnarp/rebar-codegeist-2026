// Teamwork Graph context for a design page: the people who own or
// updated it. Read only, as the person viewing (Forge can't call the
// Teamwork Graph as the app). Runs in the browser through
// `requestTeamworkGraph` from `@forge/bridge`, so this file imports
// nothing from Node.
//
// Forge Preview. developer.atlassian.com (checked 2026-12-10):
// - ui-api-bridge/requestTeamworkGraph: `(query, variables?)` resolves to
//   `{ data?, errors? }`; calls always run as the current user.
// - teamwork-graph/persisted-cypher-queries: new apps can't send raw
//   Cypher; a query is registered ahead of time (TWG Labs, or a POST to
//   `/gateway/api/twg/cypher-queries`) and run by its key through
//   `customQuery(queryKey, queryParams, first)`, `first` at most 25. An
//   execution error still answers HTTP 200, with `customQuery: null` and
//   `errors[].extensions.code`.
// - teamwork-graph/scopes: a missing scope gives a successful, empty
//   answer, not an error.
//
// Jira links were dropped on 2026-12-10: the page to work item edge
// `content_entity_links_entity` errors on Atlassian's side in TWG Labs.

/**
 * The Cypher Rebar registers once per app as a persisted query. Never sent
 * at run time: the browser sends only the key. `$pageId` is the design
 * page's ARI. It must return one column, `person`, an AtlassianUser.
 *
 * The one place to change if the registered query changes. The
 * alternative, editors only:
 * MATCH (person:AtlassianUser)-[:atlassian_user_updated_confluence_page]->(page:ConfluencePage {ari: $pageId}) RETURN DISTINCT person
 */
export const PAGE_CONTEXT_CYPHER =
  "MATCH (person:AtlassianUser)-[:atlassian_user_owns_confluence_page|atlassian_user_updated_confluence_page]->(page:ConfluencePage {ari: $pageId}) RETURN DISTINCT person";

/** The parameters the persisted query declares, for registering it. */
export const PAGE_CONTEXT_PARAMS = [
  { name: "pageId", type: "ARI", required: true },
] as const;

/**
 * The GraphQL that runs the persisted query by its key.
 *
 * shortcut: one page of 25 people, no `after` cursor; page on
 * `pageInfo.hasNextPage` if design pages turn out to have more.
 */
export const PAGE_CONTEXT_QUERY = `query rebar_pageContext($queryKey: String!, $queryParams: CypherRequestParams) {
  customQuery(queryKey: $queryKey, queryParams: $queryParams, first: 25) {
    edges {
      node {
        columns {
          key
          value {
            __typename
            ... on CypherQueryResultNode {
              id
              data {
                __typename
                ... on AtlassianUser { accountId name }
              }
            }
          }
        }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}`;

/** The result column that holds the person. */
const PERSON_COLUMN = "person";

/** A person who owns or updated the design page. */
export interface GraphPerson {
  accountId: string;
  name: string;
}

/** What the graph gave for a page. */
export type GraphContext =
  | { kind: "found"; people: GraphPerson[] }
  | { kind: "empty" }
  | { kind: "error"; reason: string };

/** What the review shows while the graph is asked. */
export type GraphView = GraphContext | { kind: "loading" };

/** The bridge call, as `@forge/bridge` types it. */
export type GraphRequest = (
  query: string,
  variables?: Record<string, unknown>,
) => Promise<unknown>;

/** The persisted query to run for this page, from the resolver. */
export interface GraphQuery {
  key: string | null;
  pageAri: string | null;
}

const MAX_TEXT = 200;

/**
 * Asks the graph for the people who own or updated the page, and never
 * throws: any failure is an `error`, an answer with no people is
 * `empty`. Logs which case happened, so a quiet "No page owners or
 * editors found" can be told apart in the browser console.
 *
 * @param request The bridge's `requestTeamworkGraph`.
 * @param query The query key and page ARI.
 * @returns The people, or why there are none.
 */
export async function loadGraphContext(
  request: GraphRequest,
  query: GraphQuery,
): Promise<GraphContext> {
  let context: GraphContext;
  if (query.key === null || query.pageAri === null) {
    context = {
      kind: "error",
      reason:
        query.key === null ? "no query key configured" : "no page to look up",
    };
  } else {
    try {
      context = readGraphResult(
        await request(PAGE_CONTEXT_QUERY, {
          queryKey: query.key,
          queryParams: { pageId: query.pageAri },
        }),
      );
    } catch (error) {
      context = { kind: "error", reason: `request failed: ${String(error)}` };
    }
  }
  if (context.kind === "error") {
    console.warn(`Teamwork Graph: error, ${context.reason}`);
  } else if (context.kind === "empty") {
    console.info(
      "Teamwork Graph: empty list, no page owners or editors for this page",
    );
  } else {
    console.info(
      `Teamwork Graph: found ${String(context.people.length)} page owners or editors`,
    );
  }
  return context;
}

/**
 * Reads a `requestTeamworkGraph` answer: the `person` column of each row,
 * once per account. GraphQL errors, a null `customQuery` or an answer of
 * the wrong shape are errors; no rows, or rows with no usable person, are
 * empty.
 *
 * @param result The bridge's answer.
 * @returns The people, or why there are none.
 */
export function readGraphResult(result: unknown): GraphContext {
  if (!isRecord(result)) {
    return { kind: "error", reason: "no answer" };
  }
  const { errors, data } = result;
  if (Array.isArray(errors) && errors.length > 0) {
    return { kind: "error", reason: errorCodes(errors) };
  }
  const custom = isRecord(data) ? data.customQuery : undefined;
  if (!isRecord(custom) || !Array.isArray(custom.edges)) {
    return { kind: "error", reason: "no customQuery result" };
  }
  const people = new Map<string, GraphPerson>();
  for (const edge of custom.edges) {
    const columns = isRecord(edge) && isRecord(edge.node) && edge.node.columns;
    if (!Array.isArray(columns)) {
      continue;
    }
    const column: unknown = columns.find(
      (each: unknown) => isRecord(each) && each.key === PERSON_COLUMN,
    );
    const person = personOf(nodeData(column));
    if (person !== null && !people.has(person.accountId)) {
      people.set(person.accountId, person);
    }
  }
  return people.size === 0
    ? { kind: "empty" }
    : { kind: "found", people: [...people.values()] };
}

/**
 * The page's ARI for the graph.
 *
 * @param cloudId The site's cloud id.
 * @param pageId The Confluence page id.
 * @returns `ari:cloud:confluence:<cloudId>:page/<pageId>`, or null.
 */
export function pageAri(cloudId: unknown, pageId: unknown): string | null {
  return typeof cloudId === "string" &&
    /^[\w-]+$/.test(cloudId) &&
    typeof pageId === "string" &&
    /^\d+$/.test(pageId)
    ? `ari:cloud:confluence:${cloudId}:page/${pageId}`
    : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function errorCodes(errors: unknown[]): string {
  return errors
    .map((error) => {
      if (!isRecord(error)) {
        return "unknown";
      }
      const code = isRecord(error.extensions) ? error.extensions.code : null;
      return typeof code === "string" ? code : "unknown";
    })
    .join(", ");
}

function nodeData(column: unknown): Record<string, unknown> | null {
  if (!isRecord(column) || !isRecord(column.value)) {
    return null;
  }
  const { data } = column.value;
  return isRecord(data) ? data : null;
}

function text(value: unknown): string {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT)
    : "";
}

function personOf(data: Record<string, unknown> | null): GraphPerson | null {
  if (data?.__typename !== "AtlassianUser") {
    return null;
  }
  const accountId = text(data.accountId);
  const name = text(data.name);
  return accountId === "" || name === "" ? null : { accountId, name };
}
