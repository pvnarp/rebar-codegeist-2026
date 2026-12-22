import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tabAfter } from "../static/welcome/src/tabs";

describe("tabAfter", () => {
  it("steps right and wraps to the first tab", () => {
    expect(tabAfter(0, "ArrowRight", 2)).toBe(1);
    expect(tabAfter(1, "ArrowRight", 2)).toBe(0);
  });

  it("steps left and wraps to the last tab", () => {
    expect(tabAfter(1, "ArrowLeft", 2)).toBe(0);
    expect(tabAfter(0, "ArrowLeft", 2)).toBe(1);
  });

  it("jumps to the ends on Home and End", () => {
    expect(tabAfter(2, "Home", 3)).toBe(0);
    expect(tabAfter(0, "End", 3)).toBe(2);
  });

  it("leaves other keys to the browser", () => {
    expect(tabAfter(0, "Enter", 2)).toBeNull();
    expect(tabAfter(0, "Tab", 2)).toBeNull();
    expect(tabAfter(0, "ArrowDown", 2)).toBeNull();
  });

  it("moves nowhere with no tabs", () => {
    expect(tabAfter(0, "ArrowRight", 0)).toBeNull();
  });
});

// The welcome has no DOM test setup, so these read its source, as the
// edit-permission note's test does.
describe("the welcome's tabs and labels", () => {
  const welcome = readFileSync("static/welcome/src/Welcome.tsx", "utf8");

  it("marks up the two starts as tabs with their panels", () => {
    expect(welcome).toMatch(/role="tablist"/);
    expect(welcome).toMatch(/role="tab"/);
    expect(welcome).toMatch(/role="tabpanel"/);
    expect(welcome).toMatch(/aria-selected=\{tab === id\}/);
    expect(welcome).toMatch(/aria-controls=\{`panel-\$\{id\}`\}/);
    expect(welcome).toMatch(/label: "Try a sample"/);
    expect(welcome).toMatch(/label: "Paste your own"/);
  });

  it("names the main button for what the user gets", () => {
    expect(welcome).toMatch(/"Build the threat model"/);
    expect(welcome).not.toMatch(/Try it on this sample/);
  });

  it("says whether the AI pass is drafting or skipped on the new page", () => {
    const flat = welcome.replace(/\s+/g, " ");
    expect(flat).toMatch(/opened\.drafted && opened\.aiSkipped/);
    expect(flat).toMatch(
      /Its rule-pack threats are shown; the AI pass is skipped for today\./,
    );
    expect(flat).toMatch(/The AI pass is drafting its threat model\./);
    expect(flat).not.toMatch(/Its threat model is drafting\./);
  });

  it("makes the promise in the header", () => {
    expect(welcome).toMatch(
      /Design page in, Jira stories out, in about a minute/,
    );
  });
});
