import { describe, expect, it } from "vitest";
import {
  diffModels,
  partKey,
  removedQuotes,
  touchedParts,
} from "../src/drift/diff";
import type { Component, Flow, SystemModel } from "../src/extract/model";

const part = (
  id: string,
  name: string,
  kind: Component["kind"],
  source: string[],
): Component => ({ id, name, kind, boundary: null, source });

const flow = (
  id: string,
  from: string,
  to: string,
  data: string,
  source: string[],
): Flow => ({ id, from, to, data, crossesBoundary: false, source });

const model = (components: Component[], flows: Flow[] = []): SystemModel => ({
  components,
  flows,
  boundaries: [],
  assumptions: [],
});

const before = model(
  [
    part("c1", "Refunds API", "process", ["s1"]),
    part("c2", "Ledger", "store", ["s2"]),
    part("c3", "Partner", "external", ["s3"]),
  ],
  [
    flow("f1", "c3", "c1", "refund request", ["s3"]),
    flow("f2", "c1", "c2", "refund record", ["s2"]),
  ],
);
const beforeText = [
  { sid: "s1", text: "The Refunds API takes refunds." },
  { sid: "s2", text: "It writes each refund to the ledger." },
  { sid: "s3", text: "Partners send refund requests." },
];

describe("diffModels", () => {
  it("finds nothing when the model and its sentences are the same", () => {
    // A new sentence first shifts every id; the text is what counts.
    const text = [{ sid: "s1", text: "Intro." }, ...beforeText].map(
      (sentence, i) => ({ ...sentence, sid: `s${String(i + 1)}` }),
    );
    const after = model(
      [
        part("c9", "refunds  api", "process", ["s2"]),
        part("c8", "Ledger", "store", ["s3"]),
        part("c7", "Partner", "external", ["s4"]),
      ],
      [
        flow("f7", "c7", "c9", "Refund request", ["s4"]),
        flow("f8", "c9", "c8", "refund record", ["s3"]),
      ],
    );
    expect(diffModels(before, beforeText, after, text)).toEqual([]);
  });

  it("finds added, removed and changed components", () => {
    const after = model([
      part("c1", "Refunds API", "store", ["s1"]),
      part("c2", "Ledger", "store", ["s2"]),
      part("c4", "Fraud check", "process", ["s4"]),
    ]);
    const text = [...beforeText, { sid: "s4", text: "A fraud check runs." }];
    expect(
      diffModels(model(before.components), beforeText, after, text),
    ).toEqual([
      { change: "changed", kind: "component", name: "Refunds API", ends: [] },
      { change: "added", kind: "component", name: "Fraud check", ends: [] },
      { change: "removed", kind: "component", name: "Partner", ends: [] },
    ]);
  });

  it("counts a part as changed when the text it cites changed", () => {
    const text = [
      beforeText[0],
      { sid: "s2", text: "It writes each refund to the ledger, encrypted." },
      beforeText[2],
    ].filter((sentence) => sentence !== undefined);
    const changes = diffModels(
      model(before.components),
      beforeText,
      model(before.components),
      text,
    );
    expect(changes).toEqual([
      { change: "changed", kind: "component", name: "Ledger", ends: [] },
    ]);
  });

  it("matches flows by the names of their ends", () => {
    const after = model(before.components, [
      flow("f1", "c3", "c1", "refund request and card number", ["s3"]),
      flow("f3", "c2", "c3", "statement", ["s2"]),
    ]);
    expect(diffModels(before, beforeText, after, beforeText)).toEqual([
      {
        change: "changed",
        kind: "flow",
        name: "Partner to Refunds API",
        ends: ["Partner", "Refunds API"],
      },
      {
        change: "added",
        kind: "flow",
        name: "Ledger to Partner",
        ends: ["Ledger", "Partner"],
      },
      {
        change: "removed",
        kind: "flow",
        name: "Refunds API to Ledger",
        ends: ["Refunds API", "Ledger"],
      },
    ]);
  });
});

describe("touchedParts", () => {
  it("covers changed components and both ends of changed flows", () => {
    expect(
      touchedParts([
        { change: "added", kind: "component", name: "Fraud Check", ends: [] },
        {
          change: "removed",
          kind: "flow",
          name: "Partner to Refunds API",
          ends: ["Partner", "Refunds API"],
        },
      ]),
    ).toEqual(new Set(["fraud check", "partner", "refunds api"]));
  });
});

describe("removedQuotes", () => {
  it("names threats whose quoted sentence is gone", () => {
    expect(
      removedQuotes(
        [
          { id: "kept", quotes: ["Partners send refund requests."] },
          { id: "gone", quotes: ["Partners send refund requests.", "Old."] },
          { id: "empty", quotes: [""] },
        ],
        beforeText,
      ),
    ).toEqual(["gone"]);
  });
});

describe("partKey", () => {
  it("ignores case and spacing", () => {
    expect(partKey("  Refunds   API ")).toBe("refunds api");
  });
});
