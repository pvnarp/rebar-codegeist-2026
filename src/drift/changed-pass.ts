import { EXTRACT_VERSION } from "../../prompts/extract-v1";
import type { SavedDraft, Sentence } from "../api/types";
import { draftPartsWithAi } from "../draft/ai-pass";
import { sentencesFor } from "../draft/pass-version";
import { draftParts } from "../extract/parts";
import { failAiPass, finishAiPass, type JobKey } from "../store/ai-jobs";
import { clearDrift, loadDrift } from "../store/drift";
import { saveSystemModel } from "../store/system-model";
import { partKey, touchedParts } from "./diff";

const GONE =
  "The page changed again before Rebar could check it. Redraft open threats to see the new threat model.";

/**
 * The AI pass behind **Check the changed parts**. It publishes the model
 * the second look drew from the edited page, then drafts threats for the
 * changed parts only. AI threats on parts that didn't change are kept as
 * they are, reviewed or not; the person's check already carried them to
 * the new version. One run of the daily cap was taken when it was queued.
 *
 * @param key The pass, with the edited page's text.
 * @param draft The saved draft of the edited page.
 * @param sentences The edited page's sentences.
 * @param now The clock.
 */
export async function runChangedPass(
  key: JobKey,
  draft: SavedDraft,
  sentences: readonly Sentence[],
  now: () => Date,
): Promise<void> {
  const drift = await loadDrift(key.pageId);
  if (
    drift?.status !== "ready" ||
    drift.model === null ||
    drift.textHash !== key.textHash
  ) {
    await failAiPass(key, GONE, now());
    return;
  }
  await saveSystemModel(
    key,
    EXTRACT_VERSION,
    "ready",
    drift.model,
    null,
    now(),
  );
  const touched = touchedParts(drift.changes);
  const onTouched = (part: string): boolean => touched.has(partKey(part));
  const parts = draftParts(drift.model).filter(({ name }) => onTouched(name));
  const ruleThreats = draft.threats.filter(
    ({ origin, current, part }) =>
      origin === "rule" && current && onTouched(part),
  );
  const result =
    parts.length === 0
      ? { threats: [], dropped: 0 }
      : await draftPartsWithAi(
          draft.pageTitle,
          sentencesFor(key.promptVersion, sentences) ?? sentences,
          parts,
          ruleThreats,
        );
  const untouched = draft.threats
    .filter(({ origin, part }) => origin === "ai" && !onTouched(part))
    .map(({ id }) => id);
  console.info(
    `Second look for page ${key.pageId}: ${String(result.threats.length)} kept, ${String(result.dropped)} dropped, ${String(parts.length)} changed parts`,
  );
  if (
    await finishAiPass(
      key,
      result.threats,
      sentences,
      now(),
      [],
      result.dropped,
      untouched,
    )
  ) {
    await clearDrift(key.pageId);
  }
}
