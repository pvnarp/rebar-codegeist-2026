import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const manifest = readFileSync(join(__dirname, "..", "manifest.yml"), "utf8");

/** The rovo:agent, rovo:mcp and action modules: everything Rovo reads. */
function rovoModules(): string {
  const start = manifest.indexOf("  rovo:agent:");
  const end = manifest.indexOf("  confluence:contentBylineItem:");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return manifest.slice(start, end);
}

describe("Rovo wording in manifest.yml", () => {
  it("has the agent prompt and all 17 Rovo descriptions in view", () => {
    const rovo = rovoModules();
    expect(rovo).toContain("prompt: >");
    // 1 agent, 7 actions, 9 action inputs.
    expect(rovo.match(/^\s+description: .+$/gm)).toHaveLength(17);
  });

  it("says threat, never risk, in any Rovo description or the agent prompt", () => {
    const rovo = rovoModules();
    const descriptions = rovo.match(/^\s+description: .+$/gm) ?? [];
    for (const line of descriptions) {
      expect(line).not.toMatch(/\brisks?\b/i);
    }
    const prompt = rovo.slice(
      rovo.indexOf("prompt: >"),
      rovo.indexOf("conversationStarters:"),
    );
    expect(prompt).not.toMatch(/\brisks?\b/i);
  });
});
