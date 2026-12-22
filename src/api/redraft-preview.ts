import type { Draft, RedraftPreview, RedraftPreviewResponse } from "./types";
import { MAX_AI_CHARS } from "../draft/ai-job";
import { passVersion } from "../draft/pass-version";
import { looksLikeDesign } from "../page/design-check";
import { textHash } from "../draft/text-hash";
import { readPage } from "../page/read-page";
import { donePassFor, runsLeftToday } from "../store/ai-jobs";
import { draftFromPage } from "./draft-threats";
import { EDIT_ONLY, withPage, type ContentContext } from "./macro-context";

/**
 * Says, before a redraft runs, what it would do with the AI pass and how
 * many AI runs the page has left today, so the confirm line shows real
 * numbers. It reads the page and the usage counts only: it takes no run
 * and saves nothing.
 *
 * shortcut: a pass still running on the same text reads as `runs`,
 * though Draft would wait for it; the card shows that pass as drafting.
 *
 * @param context The Forge resolver context.
 * @param now The time, to know which day's runs count.
 * @returns The preview, or a message to show.
 */
export function redraftPreview(
  context: ContentContext,
  now: Date = new Date(),
): Promise<RedraftPreviewResponse> {
  return withPage<RedraftPreviewResponse>(context, async (call) => {
    if (!call.access.canEdit) {
      return { ok: false, message: EDIT_ONLY };
    }
    const page = await readPage(call.type, call.id);
    const fresh = draftFromPage(page);
    const { runsLeft, waitMs } = await runsLeftToday(call.id, now);
    // Draft checks the design first and stops there: nothing saved, no pass.
    if (!looksLikeDesign(page.doc, fresh.sentences)) {
      return { ok: true, preview: { ai: "not-design", runsLeft } };
    }
    const done = await donePassFor(call.id);
    return {
      ok: true,
      preview: previewOf(fresh, done, runsLeft, waitMs),
    };
  });
}

/**
 * The preview for a fresh draft, in queueAiPass's order: an empty or too
 * long page gets no pass, a done pass of the same text is reused, then
 * the daily caps, then the page's 2-minute gap.
 *
 * @param fresh The rule-pack draft of the page as it is now.
 * @param done The page's done pass, if any.
 * @param runsLeft AI runs the page may still start today.
 * @param waitMs Time until the page's gap ends.
 * @returns What a redraft would do with the AI pass.
 */
export function previewOf(
  fresh: Pick<Draft, "pageTitle" | "sentences">,
  done: { textHash: string; promptVersion: string } | null,
  runsLeft: number,
  waitMs: number,
): RedraftPreview {
  const chars = fresh.sentences.reduce((sum, { text }) => sum + text.length, 0);
  if (fresh.sentences.length === 0 || chars > MAX_AI_CHARS) {
    return { ai: "no-ai", runsLeft };
  }
  if (
    done !== null &&
    done.textHash === textHash(fresh) &&
    done.promptVersion === passVersion(null)
  ) {
    return { ai: "unchanged", runsLeft };
  }
  if (runsLeft === 0) {
    return { ai: "none-left", runsLeft };
  }
  return waitMs > 0
    ? { ai: "wait", runsLeft, waitMs }
    : { ai: "runs", runsLeft };
}
