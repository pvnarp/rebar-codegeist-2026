# Design: AI pass

As the code is on main.

## Flow

1. After `saveDraft`, `queueAiPass` (`src/draft/ai-job.ts`) builds a job key: page id, page version, SHA-256 of the title and sentences (`textHash`), and `PROMPT_VERSION` (`draft-v1`).
2. `requestAiPass` (`src/store/ai-jobs.ts`) answers `cached`, `busy`, `capped` or `queued`. Only `queued` pushes to the `ai-draft` queue.
3. The consumer runs `runAiPass`: `parseKey` checks the body, `startAiPass` claims it if it is still the latest, the saved draft and sentences are loaded, and `draftWithAi` (`src/draft/ai-pass.ts`) calls `chat` with `tool_choice` forced to `record_threats` and 8000 output tokens.
4. `validateAiThreats` (`src/validate/ai-threats.ts`) checks the output. A `TypeError` (wrong shape) gets one retry with the error.
5. `finishAiPass` saves the kept threats, with a note in `message` when the checks dropped some; `failAiPass` records a note. Errors are never rethrown, so the queue does not retry.
6. The macro polls `loadDraft` every 5 seconds, up to 60 times, while the pass is queued or running.

## Modules

| Path | Job |
|---|---|
| `prompts/draft-v1.ts` | System prompt, `TOOL_NAME`, `TOOL_PARAMETERS`, `MAX_AI_THREATS` (16), `pageMessage` data block |
| `src/draft/ai-job.ts` | Queue a pass, hash text, run a pass |
| `src/draft/ai-pass.ts` | LLM call with forced tool, one retry |
| `src/validate/ai-threats.ts` | Field, citation, key-word, duplicate, per-part and total checks; ids `ai-` plus twelve hex digits |
| `src/store/ai-jobs.ts` | Job state, `STALE_AFTER_MS` (15 minutes), `DAILY_CAP` (20) |
| `static/map/src/App.tsx` (`AiLine`), `ThreatCard.tsx` | Progress line and **AI** tag |

## Forge modules and scopes

| Module | Key | In use |
|---|---|---|
| `llm` with model `claude` | `draft` | Yes |
| `consumer` on queue `ai-draft` | `ai-draft-consumer` | Yes |
| `function`, 300 second timeout | `ai-draft` | Yes |

No product scope beyond those in [core-draft](../core-draft/design.md). The `llm` module is shown at install.

## Data model (in use)

| Table | Key fields |
|---|---|
| `ai_job` | page_id (key), page_version, text_hash, prompt_version, status (`queued`, `running`, `done`, `failed`), threat_count, message, requested_by, updated_at |
| `ai_usage` | day (key), runs |

AI threats go in `threat` with origin `ai`.

## Slow AI or out of quota: no retry

product.md says a slow or quota-limited pass keeps trying in the background, then shows a plain error with retry. security.md and the current code never re-run a failed pass. Polling only reads job state; it does not retry. Pavan settled it on 2026-12-09 (docs/decisions.md): no retry. A failed pass is skipped and the macro says "AI pass skipped", with the rule pack's threats.

## Testing

| Test file | Covers |
|---|---|
| `tests/ai-job.test.ts` | Queueing, hash, run, skip, failure notes |
| `tests/ai-pass.test.ts` | Forced tool call and one retry, with a mocked `chat` |
| `tests/ai-validate.test.ts` | Every validation rule |
| `tests/ai-store.test.ts` | Job state, cache, busy, cap, reviews kept |

All tests mock the LLM. The pass has never run live.
