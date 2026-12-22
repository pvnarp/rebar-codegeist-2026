import { liveChannelFor } from "../live/page-channel";
import { withPage, type ContentContext } from "./macro-context";
import type { LiveResponse } from "./types";

const UNAVAILABLE =
  "Live updates are off for now. Reload the page to see changes.";

/**
 * The live channel of the page the macro sits on, with a subscribe-only
 * token. Like a load, it needs read access to the page in the context, so
 * a person gets updates only for pages they can read.
 *
 * @param context The Forge resolver context.
 * @returns The channel, or a message to show.
 */
export function liveChannel(context: ContentContext): Promise<LiveResponse> {
  return withPage<LiveResponse>(context, async (call) => {
    const live = await liveChannelFor(call.id);
    return live === null
      ? { ok: false, message: UNAVAILABLE }
      : { ok: true, live };
  });
}
