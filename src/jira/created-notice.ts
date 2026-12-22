/** Most story keys the notice after Create stories names. */
export const MAX_KEYS_SHOWN = 3;

/**
 * What the notice says about the stories one click created, as its
 * parts: the lead-in, the keys it names and how many more there are.
 *
 * @param keys The new issues' keys, in the order they were made.
 * @returns The parts; the macro links each key when the site is known.
 */
export function createdParts(keys: readonly string[]): {
  lead: string;
  shown: string[];
  more: number;
} {
  const count = keys.length;
  return {
    lead: `Created ${String(count)} ${count === 1 ? "story" : "stories"}: `,
    shown: keys.slice(0, MAX_KEYS_SHOWN),
    more: Math.max(0, count - MAX_KEYS_SHOWN),
  };
}

/**
 * The notice's plain-text line for the stories one click created, such
 * as "Created 1 story: RD-1." It is shown as is when the site address
 * is unknown.
 *
 * @param keys The new issues' keys.
 * @returns The line.
 */
export function createdLine(keys: readonly string[]): string {
  const { lead, shown, more } = createdParts(keys);
  return `${lead}${shown.join(", ")}${more > 0 ? ` and ${String(more)} others` : ""}.`;
}

/**
 * A link to a Jira issue by its key.
 *
 * @param siteUrl The site address.
 * @param key The issue key.
 * @returns The address.
 */
export function issueUrl(siteUrl: string, key: string): string {
  return `${siteUrl}/browse/${encodeURIComponent(key)}`;
}

/**
 * A link to a Jira search for exactly these issues.
 *
 * @param siteUrl The site address.
 * @param keys The issue keys.
 * @returns The address.
 */
export function keysSearchUrl(
  siteUrl: string,
  keys: readonly string[],
): string {
  return `${siteUrl}/issues/?jql=${encodeURIComponent(`key in (${keys.join(", ")})`)}`;
}
