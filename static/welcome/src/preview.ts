import type { SampleChoice, Severity } from "../../../src/api/types";

/** Most severe first, as the threat cards sort. */
const ORDER: readonly Severity[] = ["Critical", "High", "Medium", "Low"];

export interface SeverityMix {
  total: number;
  /** Severities with at least one threat, most severe first. */
  parts: { severity: Severity; count: number }[];
}

/**
 * The welcome preview's numbers for a sample: how many threats its answer
 * key expects, and how many at each severity. Read from the stored key
 * counts; nothing is drafted, so no AI pass runs.
 *
 * @param expected The sample's expected counts by severity.
 * @returns The total and the non-zero severities.
 */
export function severityMix(expected: SampleChoice["expected"]): SeverityMix {
  const parts = ORDER.map((severity) => ({
    severity,
    count: expected[lower(severity)],
  })).filter(({ count }) => count > 0);
  return {
    total: parts.reduce((sum, { count }) => sum + count, 0),
    parts,
  };
}

function lower(severity: Severity): Lowercase<Severity> {
  return severity.toLowerCase() as Lowercase<Severity>;
}
