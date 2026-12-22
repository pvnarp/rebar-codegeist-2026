# Design: core draft

As the code is on main. Planned parts are marked *Planned*.

## Flow

1. The macro calls the `draftThreats` resolver.
2. `withPage` (`src/api/macro-context.ts`) takes the content id and type from the context, checks the account id, and reads the user's access with `readAccess`.
3. `draftThreats` (`src/api/draft-threats.ts`) refuses non-editors, reads the page as the user (`readPage`), and builds the draft with `draftFromPage`: ADF to text blocks (`adfToBlocks`), blocks to sentences (`toSentences`), then `applyRules`, plus the diagram, no-text, short-page and non-English notes.
4. `saveDraft` stores it, then the AI pass is queued (see [ai-pass](../ai-pass/design.md)). A queueing failure is logged and never fails the draft.
5. `stateOf` returns the saved draft, AI pass, Jira target and `canEdit` to the macro.

`reviewThreat` checks the payload with `parseReviewRequest` (threat id pattern, max 64 characters, decision, dismiss reason) before it reads anything, then `saveReview`.

## Modules

| Path | Job |
|---|---|
| `src/page/adf-text.ts` | ADF to plain text blocks in reading order; `countImages` for images and diagram macros |
| `src/page/sentences.ts` | Blocks to numbered sentences; word count |
| `src/page/language.ts` | `looksEnglish`: Latin letters and a common-word share, no outside service |
| `src/page/read-page.ts` | Page body, access and location as the user; `PageReadError` for messages |
| `src/draft/rules.ts` | Six rules: `inbound-callback-spoofing` (S), `public-endpoint-rate-limit` (D), `client-amount-tampering` (T), `admin-action-audit` (R), `self-approval` (E), `sensitive-data-at-rest` (I) |
| `src/draft/rule-pack.ts` | Runs the rules; at most three sources per threat; clause and modifier handling |
| `src/draft/control.ts` | Decides whether a sentence states a control; when in doubt, says no |
| `src/draft/severity.ts` | 3 by 3 grid and severity order |
| `src/api/macro-context.ts` | `withPage`, `stateOf`, `EDIT_ONLY` |
| `src/api/draft-threats.ts`, `review-threat.ts`, `load-draft.ts` | Resolver operations |
| `src/api/types.ts` | Types shared with the Custom UI |
| `src/store/schema.ts` | Migrations `v001` to `v010`; `withSchema` retry on a missing table |
| `src/store/drafts.ts`, `reviews.ts`, `time.ts` | Draft save and load, review with event, SQL time helpers |
| `static/map/src/App.tsx`, `ThreatCard.tsx`, `ReviewControls.tsx`, `styles.css` | Macro UI; plain CSS with design tokens |

## Forge modules and scopes

| Module | Key | In use |
|---|---|---|
| `macro` (Custom UI, resource `map`) | `rebar-threat-model` | Yes |
| `trigger` on `avi:forge:installed:app`, `avi:forge:upgraded:app` | `schema-on-install` | Yes |
| `sql` | `main` | Yes |
| `function` | `resolver`, `migrate` | Yes |
| `confluence:contentAction` page menu action (resource `map`, `hasPagePermission: EDIT`) | `rebar-page-action` | Yes |

Scope: `read:page:confluence`.

## Data model (in use)

| Table | Key fields |
|---|---|
| `model` | page_id (key), page_title, page_version, notes, created_by, created_at |
| `sentence` | page_id, position (key), sid, text |
| `threat` | page_id, threat_id (key), stride, severity, source_sids, body (JSON with quotes), origin, status, dismiss_reason, reviewed_by, reviewed_at, last_seen_version |
| `event` | id, page_id, threat_id, actor, action, before_status, after_status, reason, at (append-only) |

A threat is current when `last_seen_version` equals the model's page version. The target model in architecture.md (`component`, `flow`, `settings`, an `edited` status) arrives with later specs.

## Testing

| Test file | Covers |
|---|---|
| `tests/adf-text.test.ts`, `sentences.test.ts`, `read-page.test.ts` | Page reading |
| `tests/rule-pack.test.ts`, `control.test.ts`, `control-scope.test.ts` | Rules and control reading |
| `tests/severity.test.ts` | Grid |
| `tests/draft-threats.test.ts` | Notes, and the refunds sample's threats (golden test) |
| `tests/macro-api.test.ts` | Context, access, review parsing |
| `tests/store.test.ts`, `schema.test.ts`, `time.test.ts` | Store and migrations |

No UI tests exist for the macro.

The page menu action **Draft threat model** opens the macro view in a modal and calls `draftThreats` on open instead of `loadDraft`. The resolver checks edit access as it does for the macro; the display condition only hides the item. Fact-checked on developer.atlassian.com (manifest-reference/modules/confluence-content-action/, display-conditions/confluence/, 2026-12-05): the module needs `key`, `title` and a `resource`, names no scope, and its context gives `content.id`. It shows on blog posts too, and its documented context lists `content.subtype` but not `content.type`; without a type the resolver reads the content as a page, so on a blog post it may show a page-not-found message (not checked live).
