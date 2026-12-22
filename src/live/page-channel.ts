import { publishGlobal, signRealtimeToken } from "@forge/realtime";
import type { LiveChannel, StatusCategory, ThreatStatus } from "../api/types";

/**
 * What changed on a page, as sent to its open macros. It carries ids and
 * statuses only, never page or threat text: the macro reloads through
 * loadDraft, whose access checks decide what the person sees.
 */
export type PageChange =
  | { kind: "story"; issueId: string; status: StatusCategory | "deleted" }
  | { kind: "review"; threatId: string; status: ThreatStatus }
  | { kind: "drift"; pageVersion: number };

/**
 * The channel name for one page. Realtime keeps channels inside one app
 * installation, so another site never shares it.
 *
 * @param pageId The Confluence content id.
 * @returns The channel name.
 */
export function channelFor(pageId: string): string {
  return `rebar-page-${pageId}`;
}

/**
 * Signs a token for one page's channel. Publishing from a Jira event
 * needs a global channel, and a global channel is only as private as its
 * token: subscribers get only events published with the same claims. So
 * the page id is the claim, a subscribe token is signed only after the
 * caller's read access to that page is checked, and a publish token is
 * signed only by the backend.
 *
 * @param pageId The Confluence content id.
 * @param permission What the token allows.
 * @returns The token, or null when Realtime refused.
 */
async function sign(
  pageId: string,
  permission: "subscribe" | "publish",
): Promise<string | null> {
  // The package types token and errors as any; read them as unknown.
  const signed: { token: unknown; errors?: unknown } = await signRealtimeToken(
    channelFor(pageId),
    { pageId },
    [permission],
  );
  if (typeof signed.token !== "string" || signed.token === "") {
    console.error(
      `Realtime wouldn't sign a ${permission} token`,
      signed.errors,
    );
    return null;
  }
  return signed.token;
}

/**
 * The channel and a subscribe-only token for a page. Call it only once the
 * caller's read access to the page is checked.
 *
 * @param pageId The Confluence content id.
 * @returns The channel, or null when Realtime refused.
 */
export async function liveChannelFor(
  pageId: string,
): Promise<LiveChannel | null> {
  const token = await sign(pageId, "subscribe");
  return token === null ? null : { channel: channelFor(pageId), token };
}

/**
 * Tells a page's open macros that something changed. The change is saved
 * before this runs, so a failure here is logged and never thrown: a page
 * that misses the message shows the saved status on its next load.
 *
 * @param pageId The Confluence content id.
 * @param change What changed.
 */
export async function announce(
  pageId: string,
  change: PageChange,
): Promise<void> {
  try {
    const token = await sign(pageId, "publish");
    if (token === null) {
      return;
    }
    const published: { errors?: unknown } = await publishGlobal(
      channelFor(pageId),
      change,
      { token },
    );
    if (published.errors !== undefined && published.errors !== null) {
      console.error(
        `Couldn't publish a change to page ${pageId}`,
        published.errors,
      );
    }
  } catch (error) {
    console.error(`Couldn't publish a change to page ${pageId}`, error);
  }
}
