import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGraphContext } from "../static/map/src/GraphContext";
import type { GraphView } from "../src/graph/page-context";

// The tests have no DOM, so React's two hooks are stood in for: the
// effect runs at once, and each view the hook sets is recorded.
const { invoke, request, setView } = vi.hoisted(() => ({
  invoke: vi.fn(),
  request: vi.fn(),
  setView: vi.fn(),
}));

vi.mock("@forge/bridge", () => ({
  makeInvoke: (): typeof invoke => invoke,
  requestTeamworkGraph: request,
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (initial: unknown): [unknown, typeof setView] => [initial, setView],
  useEffect: (effect: () => void): void => {
    effect();
  },
}));

const QUERY = { key: "key-1", pageAri: "ari:cloud:confluence:c1:page/42" };

/** Runs the hook and waits for the view it sets once the graph answers. */
async function settled(): Promise<{ first: GraphView; last: GraphView }> {
  const first = useGraphContext();
  await vi.waitFor(() => {
    expect(setView).toHaveBeenCalled();
  });
  return { first, last: setView.mock.lastCall?.[0] as GraphView };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useGraphContext", () => {
  it("shows loading, then the page's owners and editors", async () => {
    invoke.mockResolvedValue(QUERY);
    request.mockResolvedValue({
      data: {
        customQuery: {
          edges: [
            {
              node: {
                columns: [
                  {
                    key: "person",
                    value: {
                      __typename: "CypherQueryResultNode",
                      id: "x",
                      data: {
                        __typename: "AtlassianUser",
                        accountId: "a-1",
                        name: "Sam",
                      },
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    });
    const { first, last } = await settled();
    expect(first).toEqual({ kind: "loading" });
    expect(invoke).toHaveBeenCalledWith("graphQuery");
    expect(last).toEqual({
      kind: "found",
      people: [{ accountId: "a-1", name: "Sam" }],
    });
  });

  it("ends empty when the graph has no one", async () => {
    invoke.mockResolvedValue(QUERY);
    request.mockResolvedValue({ data: { customQuery: { edges: [] } } });
    await expect(settled()).resolves.toMatchObject({
      last: { kind: "empty" },
    });
  });

  it("ends in an error when the graph answers with errors", async () => {
    invoke.mockResolvedValue(QUERY);
    request.mockResolvedValue({
      data: { customQuery: null },
      errors: [{ extensions: { code: "EXECUTION_ERROR" } }],
    });
    await expect(settled()).resolves.toMatchObject({
      last: { kind: "error", reason: "EXECUTION_ERROR" },
    });
  });

  it("ends in an error, without asking the graph, when Rebar's resolver fails", async () => {
    invoke.mockRejectedValue(new Error("resolver down"));
    await expect(settled()).resolves.toMatchObject({
      last: { kind: "error", reason: "no query" },
    });
    expect(request).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledWith(
      "Teamwork Graph: error, no query from Rebar",
      expect.any(Error),
    );
  });
});
