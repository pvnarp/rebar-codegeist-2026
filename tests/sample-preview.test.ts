import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Severity } from "../src/api/types";
import { RULES } from "../src/draft/rules";
import { severityMix } from "../static/welcome/src/preview";

vi.mock("@forge/sql", () => ({
  sql: {},
  migrationRunner: { enqueue: vi.fn() },
}));

const { SAMPLES } = await import("../src/api/welcome");

// The welcome preview shows each sample's expected threats by severity.
// Those counts are stored on SAMPLES; this checks them against the answer
// keys in docs/evidence, so a key and its preview can't drift apart.

const KEYS: Record<string, string> = {
  refunds: "key-refunds.md",
  rebar: "key-rebar.md",
  sso: "key-sso.md",
  "file-sharing": "key-file-sharing.md",
  "event-pipeline": "key-event-pipeline.md",
  "kep-277": "key-kep-277.md",
};

type Counts = Record<Lowercase<Severity>, number>;

/**
 * Counts a key's expected threats: section A rule-pack rows that fire and
 * that the key doesn't call wrong, plus every section B risk.
 */
function countKey(markdown: string): Counts {
  const counts: Counts = { critical: 0, high: 0, medium: 0, low: 0 };
  const add = (severity: string): void => {
    counts[severity.toLowerCase() as Lowercase<Severity>] += 1;
  };
  let section = "";
  for (const line of markdown.split("\n")) {
    const heading = /^## ([A-Z])\./.exec(line);
    if (heading?.[1] !== undefined) {
      section = heading[1];
      continue;
    }
    if (line.startsWith("## ")) {
      section = "";
      continue;
    }
    if (section === "A") {
      const cells = line.split("|").map((cell) => cell.trim());
      const fires = /^Yes, (\w+)$/.exec(cells[2] ?? "");
      const call = cells[4] ?? "";
      if (fires?.[1] !== undefined && !/^(No|Wrong)\b/.test(call)) {
        add(fires[1]);
      }
    }
    if (section === "B") {
      const severity = /Severity: (\w+)\./.exec(line);
      if (severity?.[1] !== undefined) {
        add(severity[1]);
      }
    }
  }
  return counts;
}

describe("sample preview counts", () => {
  it("covers every sample", () => {
    expect(SAMPLES.map(({ id }) => id).sort()).toEqual(
      Object.keys(KEYS).sort(),
    );
  });

  it.each(SAMPLES.map((sample) => [sample.id, sample] as const))(
    "%s matches its answer key",
    (id, sample) => {
      const key = readFileSync(
        new URL(`../docs/evidence/${KEYS[id] ?? ""}`, import.meta.url),
        "utf8",
      );
      expect(sample.expected).toEqual(countKey(key));
    },
  );

  it("counts the refunds key by hand", () => {
    // Section A: five High and one Medium. Section B: one High, three
    // Medium, one Low.
    expect(SAMPLES.find(({ id }) => id === "refunds")?.expected).toEqual({
      critical: 0,
      high: 6,
      medium: 4,
      low: 1,
    });
  });

  it("leaves out rule findings the key calls wrong", () => {
    // KEP-277's only rule finding is marked a false alarm.
    expect(SAMPLES.find(({ id }) => id === "kep-277")?.expected).toEqual({
      critical: 0,
      high: 2,
      medium: 3,
      low: 1,
    });
  });
});

interface KeyRisk {
  title: string;
  severity: string;
  cites: string[];
}

/**
 * A key's expected threats with their cites: each section A rule finding
 * the key calls right, under the rule pack's own title, and each section
 * B risk under its bold title.
 */
function keyRisks(markdown: string): KeyRisk[] {
  const risks: KeyRisk[] = [];
  const fired = new Map<string, string>();
  const ruleCites = new Map<string, string[]>();
  let section = "";
  let rule = "";
  for (const line of markdown.split("\n")) {
    if (line.startsWith("## ")) {
      section = /^## ([A-Z])\./.exec(line)?.[1] ?? "";
      continue;
    }
    if (section === "A") {
      const cells = line.split("|").map((cell) => cell.trim());
      const fires = /^Yes, (\w+)$/.exec(cells[2] ?? "");
      if (fires?.[1] !== undefined && !/^(No|Wrong)\b/.test(cells[4] ?? "")) {
        fired.set(cells[1] ?? "", fires[1]);
      }
      rule = /^\*\*([a-z-]+)[:*]/.exec(line)?.[1] ?? rule;
      const cite = /^- Cite s\d+: (.+)$/.exec(line);
      if (cite?.[1] !== undefined) {
        ruleCites.set(rule, [...(ruleCites.get(rule) ?? []), cite[1]]);
      }
      continue;
    }
    if (section !== "B") {
      continue;
    }
    // A title ends with a full stop inside the bold, which the card drops.
    const title = /^\d+\. \*\*(.+?)\.?\*\*/.exec(line);
    if (title?.[1] !== undefined) {
      risks.push({ title: title[1], severity: "", cites: [] });
      continue;
    }
    const risk = risks.at(-1);
    const severity = /Severity: (\w+)\./.exec(line);
    if (risk !== undefined && severity?.[1] !== undefined) {
      risk.severity = severity[1];
    }
    const cite = /^\s*- Cite s\d+: (.+)$/.exec(line);
    if (risk !== undefined && cite?.[1] !== undefined) {
      risk.cites.push(cite[1]);
    }
  }
  for (const [id, severity] of fired) {
    const title = RULES.find((r) => r.id === id)?.title;
    if (title !== undefined) {
      risks.push({ title, severity, cites: ruleCites.get(id) ?? [] });
    }
  }
  return risks;
}

const RANK = ["critical", "high", "medium", "low"];

function readKey(id: string): string {
  return readFileSync(
    new URL(`../docs/evidence/${KEYS[id] ?? ""}`, import.meta.url),
    "utf8",
  );
}

describe("sample preview top threats", () => {
  it.each(SAMPLES.map((sample) => [sample.id, sample] as const))(
    "%s lists three of its key's risks, word for word",
    (id, sample) => {
      const risks = keyRisks(readKey(id));
      expect(sample.top).toHaveLength(3);
      for (const threat of sample.top) {
        const risk = risks.find(({ title }) => title === threat.title);
        expect(risk, threat.title).toBeDefined();
        expect(threat.severity.toLowerCase()).toBe(
          risk?.severity.toLowerCase(),
        );
        expect(risk?.cites).toContain(threat.cite);
      }
    },
  );

  it.each(SAMPLES.map((sample) => [sample.id, sample] as const))(
    "%s lists its key's most severe threats, most severe first",
    (id, sample) => {
      // Every expected threat the counts include, rule findings too, so a
      // rule finding more severe than the three listed would fail here.
      const all = Object.entries(countKey(readKey(id)))
        .flatMap(([severity, count]) => Array<string>(count).fill(severity))
        .sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b));
      expect(sample.top.map(({ severity }) => severity.toLowerCase())).toEqual(
        all.slice(0, 3),
      );
    },
  );
});

describe("severityMix", () => {
  it("totals the counts and lists non-zero severities, most severe first", () => {
    expect(severityMix({ critical: 1, high: 4, medium: 0, low: 2 })).toEqual({
      total: 7,
      parts: [
        { severity: "Critical", count: 1 },
        { severity: "High", count: 4 },
        { severity: "Low", count: 2 },
      ],
    });
  });

  it("shows nothing for a sample that expects nothing", () => {
    expect(severityMix({ critical: 0, high: 0, medium: 0, low: 0 })).toEqual({
      total: 0,
      parts: [],
    });
  });
});
