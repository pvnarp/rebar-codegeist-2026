import { changedSinceReview } from "../store/drift";
import { countOpen, countPage, type PageCount } from "../store/jira";

/** What the byline item shows. */
export interface BylineProperties {
  title: string;
  tooltip: string;
  /** A colored dot; left out, Confluence shows the app's own icon. */
  icon?: string;
}

/**
 * The badge dots, bundled in the macro's resource. Red when a high or
 * critical threat is open, amber when only lower ones are, green when
 * every accepted threat is done. Grey when the page changed since review.
 */
export const BADGE_ICON = {
  red: "resource:map;badge-red.svg",
  amber: "resource:map;badge-amber.svg",
  green: "resource:map;badge-green.svg",
  grey: "resource:map;badge-grey.svg",
} as const;

const CHANGED_TOOLTIP =
  "The page changed since its threat model was reviewed. Open to check the changed parts.";

const UNAVAILABLE: BylineProperties = {
  title: "Threat model",
  tooltip:
    "Rebar couldn't read this page's threats just now. Reload in a minute.",
  icon: BADGE_ICON.grey,
};

const NONE: BylineProperties = {
  title: "Threat model",
  tooltip: "No accepted threats yet. Open to draft or review the threat model.",
};

/**
 * The byline title: what it counts, by name, such as "12 threats, 2
 * stories". The stories part is left out when there are none.
 *
 * @param count The page's threats and stories.
 * @returns The title, or "Threat model" for a page with no threats.
 */
export function bylineTitle({ threats, stories }: PageCount): string {
  if (threats === 0) {
    return "Threat model";
  }
  const parts = [`${String(threats)} ${threats === 1 ? "threat" : "threats"}`];
  if (stories > 0) {
    parts.push(`${String(stories)} ${stories === 1 ? "story" : "stories"}`);
  }
  return parts.join(", ");
}

/**
 * The page byline badge: how many threats and stories the page has,
 * colored by the worst accepted threat still open. Confluence calls this when the
 * page renders and after the dialog closes; it only shows counts, which
 * anyone who can see the page can see in the threat model itself.
 *
 * @param payload The byline payload from Confluence, not yet checked.
 * @returns The badge title and tooltip.
 */
export async function bylineProperties(
  payload: unknown,
): Promise<BylineProperties> {
  const id = (payload as { extension?: { content?: { id?: unknown } } } | null)
    ?.extension?.content?.id;
  if (typeof id !== "string" || !/^\d+$/.test(id)) {
    return NONE;
  }
  let counts: Awaited<ReturnType<typeof countOpen>>;
  let page: PageCount;
  let changed: boolean;
  try {
    [counts, page, changed] = await Promise.all([
      countOpen(id),
      countPage(id),
      changedSinceReview(id),
    ]);
  } catch (error) {
    console.error(`The byline for page ${id} failed`, error);
    return UNAVAILABLE;
  }
  const { accepted, open, openHigh } = counts;
  const title = bylineTitle(page);
  if (accepted === 0) {
    return { ...NONE, title };
  }
  if (changed) {
    return { title, tooltip: CHANGED_TOOLTIP, icon: BADGE_ICON.grey };
  }
  if (open === 0) {
    return {
      title,
      tooltip:
        "Every accepted threat's story is done. Open to see the threat model.",
      icon: BADGE_ICON.green,
    };
  }
  return {
    title,
    tooltip:
      openHigh > 0
        ? "A high or critical threat is open: accepted, with no story or one that isn't done. Open to see it."
        : "Accepted threats without a story, or whose story isn't done. Open to see them.",
    icon: openHigh > 0 ? BADGE_ICON.red : BADGE_ICON.amber,
  };
}
