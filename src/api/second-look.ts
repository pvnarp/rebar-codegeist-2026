import type { Queue } from "@forge/events";
import { queueAiPass } from "../draft/ai-job";
import { changedVersion, sectionOf } from "../draft/pass-version";
import { textHash } from "../draft/text-hash";
import { partKey, touchedParts } from "../drift/diff";
import { sectionOnPage } from "../drift/section";
import { tieToModel } from "../extract/parts";
import { readPage } from "../page/read-page";
import {
  carryForward,
  loadDraft,
  loadSentences,
  saveDraft,
} from "../store/drafts";
import { loadDrift } from "../store/drift";
import { loadSystemModel } from "../store/system-model";
import { draftFromPage } from "./draft-threats";
import {
  EDIT_ONLY,
  stateOf,
  withAiNotice,
  withPage,
  type ContentContext,
} from "./macro-context";
import type { MacroResponse } from "./types";

const NOTHING =
  "There are no changed parts to check. Redraft open threats to see the new threat model.";
const CHANGED_AGAIN =
  "The page changed again since Rebar compared it. Wait a minute for the new comparison, then check again.";

/**
 * **Check the changed parts**: moves the threat model to the edited page
 * and drafts threats for the parts that changed. Threats on parts that
 * didn't change, and whose quoted sentences are still on the page, are
 * carried to the new version as they are, reviews included. Threats on
 * changed parts are left to the new draft: reviewed ones stay as no
 * longer current, as after any draft. The page is read as the person,
 * who must be able to edit it, and must still match the text the second
 * look compared.
 *
 * @param context The Forge resolver context.
 * @param now The time of the check.
 * @param queue The AI pass queue, for tests.
 * @returns The macro state, or a message to show.
 */
export function checkChangedParts(
  context: ContentContext,
  now: Date = new Date(),
  queue?: Pick<Queue, "push">,
): Promise<MacroResponse> {
  return withPage(context, async (call) => {
    if (!call.access.canEdit) {
      return { ok: false, message: EDIT_ONLY };
    }
    const [reviewed, drift, saved, before] = await Promise.all([
      loadSystemModel(call.id, true),
      loadDrift(call.id),
      loadDraft(call.id),
      loadSentences(call.id),
    ]);
    if (
      drift?.status !== "ready" ||
      drift.model === null ||
      drift.changes.length === 0 ||
      reviewed?.textHash !== drift.baseHash ||
      saved === null
    ) {
      return { ok: false, message: NOTHING };
    }
    const body = await readPage(call.type, call.id);
    const page = draftFromPage(body);
    if (textHash(page) !== drift.textHash) {
      return { ok: false, message: CHANGED_AGAIN };
    }
    const drawnFor = sectionOf(reviewed.jobVersion ?? "");
    const section =
      drawnFor === null
        ? null
        : sectionOnPage(drawnFor, before, body.doc, page.sentences);
    const touched = touchedParts(drift.changes);
    const removed = new Set(drift.removedQuotes);
    const sidOf = new Map<string, string>();
    for (const { sid, text } of page.sentences) {
      if (!sidOf.has(text)) {
        sidOf.set(text, sid);
      }
    }
    const carried = saved.threats.flatMap((threat) => {
      const source = threat.quotes.map((quote) => sidOf.get(quote));
      return threat.current &&
        !touched.has(partKey(threat.part)) &&
        !removed.has(threat.id) &&
        source.length > 0 &&
        source.every((sid) => sid !== undefined)
        ? [{ id: threat.id, source }]
        : [];
    });
    const draft = {
      ...page,
      threats: tieToModel(page.threats, drift.model),
    };
    await carryForward(call.id, carried, draft.pageVersion);
    await saveDraft(call.id, draft, call.accountId, now);
    let request: string | undefined;
    try {
      request = await queueAiPass(
        call.id,
        draft,
        call.accountId,
        now,
        queue,
        null,
        changedVersion(section),
      );
    } catch (error) {
      console.error(
        `Asking for the second look's pass on page ${call.id} failed`,
        error,
      );
    }
    return withAiNotice(await stateOf(call), request);
  });
}
