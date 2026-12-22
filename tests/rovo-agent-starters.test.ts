import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const manifest = readFileSync(join(__dirname, "..", "manifest.yml"), "utf8");

/** The "- item" lines under `key:` in the threat-reviewer agent block. */
function listUnder(key: string): string[] {
  const agent = manifest.slice(
    manifest.indexOf("key: threat-reviewer"),
    manifest.indexOf("rovo:mcp:"),
  );
  const lines = agent.split("\n");
  const start = lines.findIndex((l) => l.trim() === `${key}:`);
  const items: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const m = /^\s+- (.+)$/.exec(line);
    if (!m?.[1]) break;
    items.push(m[1].trim());
  }
  return items;
}

/** Each starter and the agent action that answers it. */
const STARTER_ACTION: Record<string, string> = {
  "Can we ship this page?": "ship-check",
  "What threats are still open on this page?": "list-threats",
  "Explain the most severe threat": "explain-threat",
};

describe("Threat reviewer conversation starters", () => {
  it("has exactly 3 starters", () => {
    expect(listUnder("conversationStarters")).toHaveLength(3);
  });

  it("maps each starter to a read-only action the agent has", () => {
    const actions = listUnder("actions");
    for (const starter of listUnder("conversationStarters")) {
      const action = STARTER_ACTION[starter];
      expect(action, `no action mapped for "${starter}"`).toBeDefined();
      expect(actions).toContain(action);
      expect(action).not.toBe("draft-threats");
    }
  });
});
