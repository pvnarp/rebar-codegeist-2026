import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Rebar's accent (safety orange) must pass WCAG 2.1 AA in light and dark
// mode: 3:1 for the logo and the picked sample's border against the page,
// 4.5:1 for the call-to-action text on the accent.
//
// The accent variables in styles.css point at Atlassian tokens. The token
// values below are from @atlaskit/tokens 1.61.0 (the copy @forge/bridge
// ships), themes atlassian-light and atlassian-dark. The light ones must
// also be the CSS fallbacks, which this test checks.

const LIGHT: Record<string, string> = {
  "--ds-background-accent-orange-bolder": "#c25100",
  "--ds-background-accent-orange-bolder-hovered": "#a54800",
  "--ds-background-accent-orange-bolder-pressed": "#702e00",
  "--ds-text-inverse": "#ffffff",
  "--ds-surface": "#ffffff",
  "--ds-surface-raised": "#ffffff",
};

const DARK: Record<string, string> = {
  "--ds-background-accent-orange-bolder": "#fea362",
  "--ds-background-accent-orange-bolder-hovered": "#fec195",
  "--ds-background-accent-orange-bolder-pressed": "#fedec8",
  "--ds-text-inverse": "#1d2125",
  "--ds-surface": "#1d2125",
  "--ds-surface-raised": "#22272b",
};

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio of two colors, from 1 to 21. */
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

/** Each --rebar-* variable in styles.css: the token it reads, and its fallback. */
function accentVariables(): Map<string, { token: string; fallback: string }> {
  const css = readFileSync(
    new URL("../static/map/src/styles.css", import.meta.url),
    "utf8",
  );
  const found = new Map<string, { token: string; fallback: string }>();
  const pattern =
    /(--rebar-[\w-]+):\s*var\(\s*(--ds-[\w-]+),\s*(#[0-9a-f]{6})/gi;
  for (const [, name = "", token = "", fallback = ""] of css.matchAll(
    pattern,
  )) {
    found.set(name, { token, fallback: fallback.toLowerCase() });
  }
  return found;
}

const vars = accentVariables();

function color(theme: Record<string, string>, name: string): string {
  const token = vars.get(name)?.token ?? name;
  const value = theme[token];
  if (value === undefined) {
    throw new Error(`No value for ${name} (${token})`);
  }
  return value;
}

describe("accent variables", () => {
  it("are all declared on Atlassian tokens", () => {
    expect([...vars.keys()].sort()).toEqual([
      "--rebar-accent",
      "--rebar-accent-hovered",
      "--rebar-accent-pressed",
      "--rebar-on-accent",
    ]);
  });

  it.each([...vars])("%s falls back to the light token value", (_, v) => {
    expect(v.fallback).toBe(LIGHT[v.token]);
  });
});

describe.each([
  ["light", LIGHT],
  ["dark", DARK],
])("WCAG AA in %s mode", (_, theme) => {
  it.each(["--ds-surface", "--ds-surface-raised"])(
    "the accent is 3:1 or more against %s",
    (background) => {
      expect(
        contrast(color(theme, "--rebar-accent"), color(theme, background)),
      ).toBeGreaterThanOrEqual(3);
    },
  );

  it.each([
    "--rebar-accent",
    "--rebar-accent-hovered",
    "--rebar-accent-pressed",
  ])("call-to-action text is 4.5:1 or more on %s", (fill) => {
    expect(
      contrast(color(theme, "--rebar-on-accent"), color(theme, fill)),
    ).toBeGreaterThanOrEqual(4.5);
  });
});

// The severity colors are the bold spec's own hex values, set in
// styles.css for light (:root) and dark (html[data-color-mode="dark"]).
// Text on each fill uses its --rebar-on-sev color.
const SEVERITY_SPEC = {
  light: {
    critical: "#ae2e24",
    high: "#e2483d",
    medium: "#e2b203",
    low: "#8590a2",
  },
  dark: {
    critical: "#e2483d",
    high: "#fd9891",
    medium: "#cf9f02",
    low: "#738496",
  },
} as const;

/** The plain-hex --rebar-* values in one CSS block, by its selector. */
function blockValues(selector: string): Map<string, string> {
  const css = readFileSync(
    new URL("../static/map/src/styles.css", import.meta.url),
    "utf8",
  );
  const found = new Map<string, string>();
  const at = css.indexOf(`${selector} {\n  --rebar-sev-`);
  if (at === -1) {
    return found;
  }
  const block = css.slice(at, css.indexOf("}", at));
  for (const [, name = "", hex = ""] of block.matchAll(
    /(--rebar-[\w-]+):\s*(#[0-9a-f]{6});/gi,
  )) {
    found.set(name, hex.toLowerCase());
  }
  return found;
}

describe.each([
  ["light", ":root", LIGHT],
  ["dark", 'html[data-color-mode="dark"]', DARK],
] as const)("severity colors in %s mode", (mode, selector, theme) => {
  const values = blockValues(selector);
  const levels = ["critical", "high", "medium", "low"] as const;

  it.each(levels)("%s is the spec's color", (level) => {
    expect(values.get(`--rebar-sev-${level}`)).toBe(SEVERITY_SPEC[mode][level]);
  });

  it.each(levels)("text on %s is 4.5:1 or more", (level) => {
    const fill = values.get(`--rebar-sev-${level}`) ?? "";
    const text = values.get(`--rebar-on-sev-${level}`) ?? "";
    expect(contrast(text, fill)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(levels)("%s is never the orange accent", (level) => {
    expect(values.get(`--rebar-sev-${level}`)).not.toBe(
      theme["--ds-background-accent-orange-bolder"],
    );
  });

  it("header band text is 4.5:1 or more on the band", () => {
    expect(
      contrast(
        theme["--ds-text-inverse"] ?? "",
        theme["--ds-background-accent-orange-bolder"] ?? "",
      ),
    ).toBeGreaterThanOrEqual(4.5);
  });
});

// The review tints the picked threat's sentences and its map part with
// its severity's tint; page text (--ds-text) sits on it, and the tint must
// still read as the severity's own color next to the page.
const TEXT = { light: "#172b4d", dark: "#b6c2cf" } as const;

describe.each([
  ["light", ":root"],
  ["dark", 'html[data-color-mode="dark"]'],
] as const)("review tints in %s mode", (mode, selector) => {
  const values = blockValues(selector);
  const levels = ["critical", "high", "medium", "low"] as const;

  it.each(levels)("page text on the %s tint is 4.5:1 or more", (level) => {
    const tint = values.get(`--rebar-tint-${level}`) ?? "";
    expect(tint).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrast(TEXT[mode], tint)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(levels)("the %s tint is never the orange accent", (level) => {
    expect(values.get(`--rebar-tint-${level}`)).not.toBe(
      (mode === "light" ? LIGHT : DARK)["--ds-background-accent-orange-bolder"],
    );
  });
});

describe("contrast", () => {
  it("matches known WCAG ratios", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
});
