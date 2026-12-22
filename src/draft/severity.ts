import type { Level, Severity } from "../api/types";

/** Likelihood (rows) by impact (columns), from the architecture doc. */
const GRID: Record<Level, Record<Level, Severity>> = {
  high: { low: "Medium", medium: "High", high: "Critical" },
  medium: { low: "Low", medium: "Medium", high: "High" },
  low: { low: "Low", medium: "Low", high: "Medium" },
};

const ORDER: readonly Severity[] = ["Critical", "High", "Medium", "Low"];

/**
 * Computes a threat's severity from its likelihood and impact.
 *
 * @param likelihood How likely the attack is.
 * @param impact How bad the result would be.
 * @returns The severity from the 3 by 3 grid.
 */
export function severityOf(likelihood: Level, impact: Level): Severity {
  return GRID[likelihood][impact];
}

/**
 * Sort comparator that puts the most severe first.
 *
 * @param a The first severity.
 * @param b The second severity.
 * @returns A negative number when `a` is more severe than `b`.
 */
export function bySeverity(a: Severity, b: Severity): number {
  return ORDER.indexOf(a) - ORDER.indexOf(b);
}
