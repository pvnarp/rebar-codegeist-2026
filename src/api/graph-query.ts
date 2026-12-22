import { pageAri, type GraphQuery } from "../graph/page-context";

/**
 * The Forge environment variable that holds the persisted Teamwork Graph
 * query's key, set with `forge variables set` once the query is
 * registered. Unset, the review shows "No page owners or editors found".
 */
export const QUERY_KEY_VARIABLE = "REBAR_TWG_PAGE_QUERY_KEY";

/** The part of the resolver context this reads. */
export interface GraphContextCall {
  cloudId?: unknown;
  extension?: { content?: { id?: unknown } };
}

/**
 * The persisted query's key and the page's ARI, for the review to ask
 * the Teamwork Graph itself, as the person viewing. Reads nothing from
 * Confluence or the store, and grants nothing: the graph filters what it
 * returns by the viewer's own permissions.
 *
 * @param context The Forge resolver context.
 * @param env The process environment.
 * @returns The key and ARI, each null when unknown.
 */
export function graphQuery(
  context: GraphContextCall,
  env: Record<string, string | undefined> = process.env,
): { ok: true } & GraphQuery {
  const key = env[QUERY_KEY_VARIABLE]?.trim() ?? "";
  return {
    ok: true,
    key: /^[\w.:-]{1,100}$/.test(key) ? key : null,
    pageAri: pageAri(context.cloudId, context.extension?.content?.id),
  };
}
