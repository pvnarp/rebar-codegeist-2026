import { describe, expect, it } from "vitest";
import { toSentences, wordCount } from "../src/page/sentences";

describe("toSentences", () => {
  it("numbers sentences across blocks in page order", () => {
    expect(toSentences(["One. Two!", "Three?"])).toEqual([
      { sid: "s1", text: "One." },
      { sid: "s2", text: "Two!" },
      { sid: "s3", text: "Three?" },
    ]);
  });

  it("does not split after common abbreviations", () => {
    expect(
      toSentences(["Use a queue, e.g. Kafka. Then stop."]).map(
        ({ text }) => text,
      ),
    ).toEqual(["Use a queue, e.g. Kafka.", "Then stop."]);
  });

  it("keeps amounts and paths intact", () => {
    expect(
      toSentences(["Refunds over $200.50 call /refunds/callback."]),
    ).toHaveLength(1);
  });

  it("returns nothing for no blocks", () => {
    expect(toSentences([])).toEqual([]);
  });
});

describe("wordCount", () => {
  it("counts words across sentences", () => {
    expect(wordCount(toSentences(["Two words.", "And three more."]))).toBe(5);
  });
});
