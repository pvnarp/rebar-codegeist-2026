import { describe, expect, it } from "vitest";
import type { Sentence } from "../src/api/types";
import { alignModel } from "../src/drift/align";
import { diffModels } from "../src/drift/diff";
import type { Component, Flow, SystemModel } from "../src/extract/model";
import { layoutMap } from "../static/map/src/map";

const part = (
  id: string,
  name: string,
  source: string[],
  kind: Component["kind"] = "process",
  boundary: string | null = null,
): Component => ({ id, name, kind, boundary, source });
const flow = (
  id: string,
  from: string,
  to: string,
  data: string,
  source: string[],
): Flow => ({ id, from, to, data, crossesBoundary: false, source });
const model = (
  components: Component[],
  flows: Flow[] = [],
  boundaries: SystemModel["boundaries"] = [],
): SystemModel => ({ components, flows, boundaries, assumptions: [] });
const page = (...texts: string[]): Sentence[] =>
  texts.map((text, i) => ({ sid: `s${String(i + 1)}`, text }));

const changes = (
  reviewed: SystemModel,
  before: Sentence[],
  redrawn: SystemModel,
  after: Sentence[],
): string[] =>
  diffModels(
    reviewed,
    before,
    alignModel(reviewed, before, redrawn, after).model,
    after,
  ).map(({ name, change }) => `${name}: ${change}`);

describe("alignModel", () => {
  it("shows a part the edit replaced as removed and new, not as renamed", () => {
    expect(
      changes(
        model([part("c1", "Okta", ["s1"], "external")]),
        page("Staff sign in through Okta every day."),
        model([part("c1", "Entra ID", ["s1"], "external")]),
        page("Staff sign in through Entra ID every day."),
      ),
    ).toEqual(["Entra ID: added", "Okta: removed"]);
  });

  it("shows a part removed when its sentence is gone", () => {
    expect(
      changes(
        model([part("c1", "API", ["s1"]), part("c2", "Cache", ["s2"])]),
        page("The API takes orders.", "A cache holds prices."),
        model([part("c1", "API", ["s1"])]),
        page("The API takes orders."),
      ),
    ).toEqual(["Cache: removed"]);
  });

  it("keeps the old name on a part renamed in an edited sentence", () => {
    const before = page("The audit store keeps each sign-in for a year.");
    const after = page("The audit store keeps each sign-in for a month.");
    const { model: aligned } = alignModel(
      model([part("c1", "Audit store", ["s1"], "store")]),
      before,
      model([part("c1", "Sign-in records", ["s1"], "store")]),
      after,
    );
    expect(aligned.components.map(({ name }) => name)).toEqual(["Audit store"]);
  });

  it("keeps a part the redraw left out, in its boundary and on its flow", () => {
    const before = page(
      "The API calls the worker.",
      "The worker runs nightly.",
    );
    const after = page("Intro.", ...before.map(({ text }) => text));
    const { model: aligned } = alignModel(
      model(
        [
          part("c1", "API", ["s1"], "process", "b1"),
          part("c2", "Worker", ["s2"], "process", "b2"),
        ],
        [flow("f1", "c1", "c2", "job", ["s1"])],
        [
          { id: "b1", name: "Public", source: ["s1"] },
          { id: "b2", name: "Private network", source: ["s2"] },
        ],
      ),
      before,
      model(
        [part("c1", "API", ["s2"], "process", "b2")],
        [],
        [
          { id: "b1", name: "private network", source: ["s3"] },
          { id: "b2", name: "Public", source: ["s2"] },
        ],
      ),
      after,
    );
    expect(aligned.components).toEqual([
      part("c1", "API", ["s2"], "process", "b2"),
      part("c2", "Worker", ["s3"], "process", "b1"),
    ]);
    expect(aligned.flows).toEqual([
      { ...flow("f1", "c1", "c2", "job", ["s2"]), crossesBoundary: true },
    ]);
  });

  it("leaves out and counts a part the redraw found in unchanged text", () => {
    const before = page("The API stores orders in a table.");
    const after = page("The API stores orders in a table.", "Intro.");
    const aligned = alignModel(
      model([part("c1", "API", ["s1"])]),
      before,
      model([part("c1", "API", ["s1"]), part("c2", "Table", ["s1"], "store")]),
      after,
    );
    expect(aligned.model.components).toHaveLength(1);
    expect(aligned.ignored).toBe(1);
  });

  it("lists only the new flow between two parts that had one already", () => {
    const parts = [part("c1", "API", ["s1"]), part("c2", "Ledger", ["s1"])];
    const before = page("The API writes refunds to the ledger.");
    const after = page("Nightly totals go there too.", before[0]?.text ?? "");
    expect(
      changes(
        model(parts, [flow("f1", "c1", "c2", "refunds", ["s1"])]),
        before,
        model(
          [part("c1", "API", ["s2"]), part("c2", "Ledger", ["s2"])],
          [
            flow("f1", "c1", "c2", "nightly totals", ["s1"]),
            flow("f2", "c1", "c2", "refund records", ["s2"]),
          ],
        ),
        after,
      ),
    ).toEqual(["API to Ledger: added"]);
  });

  it("tells two names that differ only in their brackets apart", () => {
    expect(
      changes(
        model([part("c1", "API (internal)", ["s1"])]),
        page("The internal API serves staff."),
        model([part("c1", "API (external)", ["s1"])]),
        page("Anyone can call the external API."),
      ),
    ).toEqual(["API (external): added", "API (internal): removed"]);
  });
});

describe("the map with the most parts a second look compares", () => {
  it("draws 20 parts and 30 flows with no box on another", () => {
    const components = Array.from({ length: 20 }, (_, i) =>
      part(
        `c${String(i)}`,
        `Service number ${String(i)}`,
        ["s1"],
        "process",
        i % 4 === 3 ? null : `b${String(i % 4)}`,
      ),
    );
    const flows = Array.from({ length: 30 }, (_, i) =>
      flow(
        `f${String(i)}`,
        `c${String(i % 20)}`,
        `c${String((i * 3 + 1) % 20 === i % 20 ? (i + 2) % 20 : (i * 3 + 1) % 20)}`,
        `Step ${String(i)}`,
        ["s1"],
      ),
    );
    const { boxes, arrows } = layoutMap(
      model(
        components,
        flows,
        [0, 1, 2].map((i) => ({
          id: `b${String(i)}`,
          name: `Zone ${String(i)}`,
          source: ["s1"],
        })),
      ),
    );
    expect(boxes).toHaveLength(20);
    expect(arrows).toHaveLength(30);
    const overlaps = boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter(
          (b) =>
            a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height,
        ),
    );
    expect(overlaps).toEqual([]);
  });
});
