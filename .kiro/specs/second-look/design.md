# Design: second look

As the code is on main.

## Forge modules

| Module | Job |
|---|---|
| `trigger` `page-edits` on `avi:confluence:updated:page` | Start the second look (function `page-updated`) |
| (not wired) `trigger` on `avi:confluence:deleted:page` | Would delete the page's stored rows through `onPageDeleted`. Left out: the event needs `write:confluence-content`, a broad write scope; Pavan decided no on 2026-12-09 |

Fact-checked on developer.atlassian.com (events-reference/confluence/, manifest-reference/modules/trigger/, events-reference/product_events/, 2026-12-05): page events share one payload with the page at `content.id`, its type at `content.type`, its version at `content.version.number`, and `selfGenerated`; there is no body. Every page event needs `read:confluence-content.summary`; trashed and deleted events also need `write:confluence-content` ("may be removed in the future"). Events can take up to 3 minutes to arrive. `ignoreSelf`: events-reference/product_events/ shows it on a Confluence trigger, but optimise-forge-costs/ (updated Oct 29, 2026) says "`ignoreSelf` currently only works with Jira events. It is not yet supported for Confluence or other product events." So the trigger has no filter and the handler skips `selfGenerated` events. `timeoutSeconds`: manifest-reference/modules/function/ says it "applies only to the scheduled triggers module and the consumer of an asynchronous event", so the function has none; limits-invocation/ names no runtime limit for product event triggers. Runtime (limits-invocation/, rechecked 2026-12-05): functions invoked by users, web triggers or scheduled triggers stop after 25 s; only a function referenced solely by a consumer or scheduled trigger gets 55 s by default and up to 900 s. Product event triggers are not named, so the trigger is held to 25 s at best, which one extraction call with a retry can pass. The model call therefore runs on the `ai-draft` queue consumer (`timeoutSeconds: 300`). Not confirmed: whether REST v2 `GET /pages/{id}` takes a `version` parameter, so the job reads the current version and skips the event when it isn't the one named.

## Modules

| Path | Job |
|---|---|
| `src/triggers/page-events.ts` | Page update and delete handlers; `runSecondLook`, the queued model call |
| `src/drift/diff.ts` | Compare two system models; pure, unit tested |
| `src/drift/align.ts` | Match the redraw to the reviewed model, so only the edit shows in the diff; pure |
| `src/drift/section.ts` | Find the reviewed section on the edited page; pure |
| `src/drift/changed-pass.ts` | The AI pass behind **Check the changed parts** |
| `src/api/second-look.ts` | The **Check the changed parts** resolver |
| `src/store/drift.ts` | The `drift` table (v021): the reviewed model's text hash, the edited version, what changed and the edited model; page cleanup |
| `static/map/src/SecondLook.tsx` | Banner and **Check the changed parts**, and the card line for a look that is comparing or failed; the grey dotted outline in `ThreatMap.tsx`, the removed-sentence note in `App.tsx` |
| `manifest.yml` | The update trigger, its function and `read:confluence-content.summary` |

## How it runs

1. On an edit, as the app: only a page whose published model is ready and drawn from the saved draft's text. Same text as the model: clear any second look. Otherwise take a run from the daily AI cap (`takeDailyRun`, shared with the drafting pass), save the second look as running and queue it on `ai-draft` with `kind: "second-look"`. The consumer (`runSecondLook`) reads the page as the app again, stops if its text or the reviewed model moved on, then extracts, diffs and saves. A repeat event for the same edit and model reuses the saved result.
2. Components match by name and keep their type; flows match by their ends' names. A matched part or flow also counts as changed when the text of the sentences it cites changed, so a rewording about a part is seen. Changed parts are the changed components and both ends of each changed flow.
3. **Check the changed parts**, as an editor who reads the page again: the text must still match the second look. Threats on unchanged parts whose quotes are all still on the page are carried to the new version with their reviews (only their version and sentence ids move); then the rule pack draft is saved and a pass keyed `draft-v2#changed` is queued, taking a run from the cap. The pass publishes the edited model and drafts only the changed parts; AI threats on other parts are kept.
4. The byline is grey, with its counts, while a ready second look stands against the published model.
5. The summary card: `stateOf` sets `secondLookStatus` through `secondLookStatusOf` for a look against the shown model that is queued or running (`comparing`) or failed (its saved message). A look queued or running for `STALE_AFTER_MS` (15 minutes) or more reads as failed. Its row is left as it is: the next edit replaces it (`startDrift` treats it as free), and a late queue delivery can still finish it. `secondLook` is still set only for a ready look whose base hash matches. The trigger publishes a `drift` change when it queues a look, and the consumer when it finishes or saves a failure, so an open card reloads. A card open across the 15 minute mark changes only on its next load.
6. Logs: every return of `onPageUpdated` and `runSecondLook` logs one line, `Second look for page <id>: <reason>`, with ids, versions and reasons only. Thrown errors log at error level as before.
7. Older read: Confluence can answer with the version before the edit for a moment. The trigger reads again after 1 s, 2 s and 4 s (`READ_RETRY_DELAYS_MS`, 7 s of waiting over 4 reads), then logs that it gave up. limits-invocation/ (checked 2026-12-14) names 25 s for user, web trigger and scheduled calls and no separate limit for product event triggers, so this stays well inside the strictest one named. The wait is injectable, so tests don't sleep.

8. Section: a model whose `job_version` ends in `@sN-sM` was drawn for that section. Its sentence ids shift when text above it changes, so `sectionOnPage` picks the edited page's section (`pageSections`) that holds the most of its sentences, and `sentencesFor` reads that one. No such section: the look fails with the "couldn't compare" message and makes no model call. **Check the changed parts** keys its pass with the section too (`#changed@sN-sM`), so the next edit still reads one section.
9. Cap: `validateSystemModel` takes the most parts as a parameter, `MAX_PARTS` (15) by default. The second look passes `MAX_COMPARED_PARTS` (20) for every reviewed model, whatever its size. The cap counts the redraw's own parts: reviewed parts that aligning keeps are added after it, so the compared model can hold more. The card and the map are tested at 30 (tests/second-look-30-parts.test.tsx).
10. Names: the redraw's user message lists the reviewed part names in a data block of its own and asks for the same name for the same thing. The system prompt and the first draft's message are unchanged, so `EXTRACT_VERSION` is too.
11. Aligning (`alignModel`), before `diffModels`. An edited sentence is paired with the old one it shares most words with. Parts match by `partKey`, then by name without brackets, punctuation and plurals, then by a shared cited sentence when the type is the same and the edit itself didn't put the new name in or take the old name out. Then the page text decides:
    - A matched part or flow whose cited sentences are all unchanged keeps the reviewed name, type, data and citations. One with an edited sentence keeps the reviewed name, so its threats stay on it, and shows as changed.
    - A reviewed part or flow the redraw left out stays while every sentence it cites is still on the page. Otherwise it is removed.
    - A part or flow the redraw adds counts as new only when it, or a flow on it, cites text the reviewed page didn't have. Otherwise it is left out, and the log line counts such parts; **Redraft open threats** can still find it.

Depends on [extraction](../extraction/design.md) for the system model and [threat-map](../threat-map/design.md) for pins. The grey byline badge is in [live-pins](../live-pins/design.md).

## Testing

- Unit tests for the drift diff: added, removed and changed components and flows.
- A test that reviewed threats on unchanged parts are untouched.
- Aligning (tests/drift-align.test.ts), and the section, the cap and the change list through `runSecondLook` (tests/page-events.test.ts).
- Card states (comparing, failed, too many parts, stale as failed, ready unchanged), one log line per trigger return, and the older read retry (tests/second-look-card.test.tsx, tests/page-events.test.ts).
