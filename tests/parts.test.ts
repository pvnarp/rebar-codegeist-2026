import { describe, expect, it } from "vitest";
import type { Threat } from "../src/api/types";
import type { SystemModel } from "../src/extract/model";
import { allowedLetters, draftParts, tieToModel } from "../src/extract/parts";

const model: SystemModel = {
  components: [
    {
      id: "c1",
      name: "Partner",
      kind: "external",
      boundary: null,
      source: ["s1"],
    },
    {
      id: "c2",
      name: "Orders API",
      kind: "process",
      boundary: null,
      source: ["s2"],
    },
    {
      id: "c3",
      name: "Orders table",
      kind: "store",
      boundary: null,
      source: ["s3"],
    },
  ],
  flows: [
    {
      id: "f1",
      from: "c1",
      to: "c2",
      data: "Webhook",
      crossesBoundary: false,
      source: ["s4"],
    },
  ],
  boundaries: [],
  assumptions: [],
};

const threat = (stride: Threat["stride"], source: string[]): Threat => ({
  id: `t-${stride}`,
  part: "Generic part",
  stride,
  title: "A threat",
  attackStory: [],
  likelihood: { level: "low", why: "" },
  impact: { level: "low", why: "" },
  severity: "Low",
  source,
  mitigation: "",
  acceptanceCriteria: [],
  origin: "rule",
});

describe("allowedLetters", () => {
  it("follows the element table", () => {
    expect(allowedLetters({ kind: "external", name: "User" })).toEqual([
      "S",
      "R",
    ]);
    expect(allowedLetters({ kind: "process", name: "API" })).toEqual([
      "S",
      "T",
      "R",
      "I",
      "D",
      "E",
    ]);
    expect(allowedLetters({ kind: "store", name: "Orders table" })).toEqual([
      "T",
      "I",
      "D",
    ]);
  });

  it("asks R of a store only when it is an audit log", () => {
    expect(allowedLetters({ kind: "store", name: "Audit log" })).toEqual([
      "T",
      "R",
      "I",
      "D",
    ]);
    expect(allowedLetters({ kind: "store", name: "Catalog" })).toEqual([
      "T",
      "I",
      "D",
    ]);
  });
});

describe("draftParts", () => {
  it("gives each part its own sentences, then its flows'", () => {
    expect(draftParts(model).map(({ source }) => source)).toEqual([
      ["s1", "s4"],
      ["s2", "s4"],
      ["s3"],
    ]);
  });
});

describe("tieToModel", () => {
  it("puts a threat on the part its sentence is about", () => {
    const [onStore] = tieToModel([threat("I", ["s3"])], model);
    expect(onStore?.part).toBe("Orders table");
  });

  it("prefers the part that cites the sentence over one whose flow does", () => {
    const [spoof] = tieToModel([threat("S", ["s1"])], model);
    expect(spoof?.part).toBe("Partner");
  });

  it("skips a part whose letters don't allow the threat", () => {
    // s4 is on the flow between Partner and Orders API; only the API allows T.
    const [tamper] = tieToModel([threat("T", ["s4"])], model);
    expect(tamper?.part).toBe("Orders API");
  });

  it("keeps the threat's own part when no part fits", () => {
    const [left] = tieToModel(
      [threat("E", ["s3"]), threat("T", ["s9"])],
      model,
    );
    expect(left?.part).toBe("Generic part");
  });
});
