import type { MacroResponse } from "./types";
import { stateOf, withPage, type ContentContext } from "./macro-context";

/**
 * Loads the saved threat model for the page the macro sits on.
 *
 * @param context The Forge resolver context.
 * @returns The saved draft, if any, or a message to show.
 */
export function loadDraft(context: ContentContext): Promise<MacroResponse> {
  return withPage(context, stateOf);
}
