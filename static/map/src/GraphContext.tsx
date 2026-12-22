import { makeInvoke, requestTeamworkGraph } from "@forge/bridge";
import { useEffect, useState } from "react";
import type { Definitions } from "../../../src/api/types";
import {
  loadGraphContext,
  type GraphView,
} from "../../../src/graph/page-context";

const invoke = makeInvoke<Definitions>();

/**
 * Asks the Teamwork Graph once for the page's owners and editors. Any
 * failure, even of the resolver, ends as an error the detail panel's Page
 * owners row shows as "none found"; the rest of the review doesn't wait
 * on it.
 *
 * @returns What the graph gave, or loading.
 */
export function useGraphContext(): GraphView {
  const [view, setView] = useState<GraphView>({ kind: "loading" });
  useEffect(() => {
    let stopped = false;
    invoke("graphQuery")
      .then((query) => loadGraphContext(requestTeamworkGraph, query))
      .catch((error: unknown) => {
        console.warn("Teamwork Graph: error, no query from Rebar", error);
        return { kind: "error", reason: "no query" } as const;
      })
      .then((context) => {
        if (!stopped) {
          setView(context);
        }
      }, console.error);
    return (): void => {
      stopped = true;
    };
  }, []);
  return view;
}
