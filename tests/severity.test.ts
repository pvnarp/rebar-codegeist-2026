import { describe, expect, it } from "vitest";
import type { Level, Severity } from "../src/api/types";
import { bySeverity, severityOf } from "../src/draft/severity";

describe("severityOf", () => {
  const cases: [Level, Level, Severity][] = [
    ["high", "high", "Critical"],
    ["high", "medium", "High"],
    ["high", "low", "Medium"],
    ["medium", "high", "High"],
    ["medium", "medium", "Medium"],
    ["medium", "low", "Low"],
    ["low", "high", "Medium"],
    ["low", "medium", "Low"],
    ["low", "low", "Low"],
  ];

  it.each(cases)(
    "likelihood %s and impact %s give %s",
    (likelihood, impact, severity) => {
      expect(severityOf(likelihood, impact)).toBe(severity);
    },
  );
});

describe("bySeverity", () => {
  it("sorts the most severe first", () => {
    const sorted: Severity[] = ["Low", "Critical", "Medium", "High"];
    expect(sorted.sort(bySeverity)).toEqual([
      "Critical",
      "High",
      "Medium",
      "Low",
    ]);
  });
});
