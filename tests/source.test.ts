import { describe, expect, it } from "vitest";
import { sourceSentences } from "../static/map/src/source";

const sentences = [
  { sid: "s1", text: "The partner sends a webhook." },
  { sid: "s2", text: "We store the card number." },
  { sid: "s3", text: "Admins can refund any order." },
];

describe("sourceSentences", () => {
  it("finds the sentences a threat came from", () => {
    const threat = {
      source: ["s1", "s3"],
      quotes: ["The partner sends a webhook.", "Admins can refund any order."],
    };
    expect(sourceSentences(threat, sentences)).toEqual(new Set(["s1", "s3"]));
  });

  it("skips an id that now names another sentence", () => {
    const threat = {
      source: ["s2"],
      quotes: ["We log the card number."],
    };
    expect(sourceSentences(threat, sentences)).toEqual(new Set());
  });

  it("skips an id the latest draft no longer has", () => {
    const threat = { source: ["s9"], quotes: ["Gone from the page."] };
    expect(sourceSentences(threat, sentences)).toEqual(new Set());
  });
});
