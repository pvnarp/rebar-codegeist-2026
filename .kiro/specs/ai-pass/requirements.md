# Requirements: AI pass

A background AI pass drafts more threats from the page sentences, checked before they are shown. Based on [product.md](../../../docs/product.md), [architecture.md](../../../docs/architecture.md), [security.md](../../../docs/security.md) and the code on main. product.md wins on any conflict.

## Requirement 1: Queue one pass per draft

**User story:** As an editor, I want the rule pack's threats at once and the AI's soon after, so that I can start reviewing without waiting.

1. WHEN an editor drafts a page that has text THE SYSTEM SHALL show the rule pack's threats at once and queue one AI pass.
2. WHEN the same page text was already drafted with the same prompt version THE SYSTEM SHALL not queue a pass.
3. WHEN a pass for the page is queued or running and is under 15 minutes old THE SYSTEM SHALL not queue another.
4. WHEN the installation has started 20 passes today THE SYSTEM SHALL not queue a pass and SHALL show a plain note.
5. WHEN queueing fails THE SYSTEM SHALL still save the rule-pack draft and record the pass as failed with a note.

## Requirement 2: Run the pass

**User story:** As the app owner, I want the pass bounded and safe, so that page text cannot steer it and cost stays capped.

1. THE SYSTEM SHALL run the pass from a queue consumer with a 300 second limit, as the app, reading only the sentences the store holds for the page, never the page itself.
2. THE SYSTEM SHALL draft with `claude-sonnet-5` through the Forge LLM API, forcing one output tool whose parameters are the schema.
3. THE SYSTEM SHALL put the page text in a marked data block that the prompt treats as data only.
4. WHEN the answer is not the right shape THE SYSTEM SHALL ask once more with the error, and after a second failure SHALL record the pass as failed.
5. WHEN the page was drafted again before the pass started THE SYSTEM SHALL skip the old pass.
6. WHEN a pass fails THE SYSTEM does not retry it on its own (decided 2026-12-09).

## Requirement 3: Check every AI threat

**User story:** As a reviewer, I want every AI threat tied to a real sentence, so that I never review a made-up citation.

1. WHEN an AI threat is missing a field, cites a sentence the page does not have, or shares no key word with what it cites THE SYSTEM SHALL drop it.
2. WHEN an AI threat repeats a rule-pack threat (same STRIDE letter on a sentence the rule pack cites) or an earlier AI threat THE SYSTEM SHALL drop it.
3. THE SYSTEM SHALL compute severity from the grid, never from the model.
4. THE SYSTEM SHALL keep at most four threats per part and sixteen in all, most severe first.
5. THE SYSTEM SHALL keep AI text to single plain lines within length limits.
6. WHEN the checks drop some threats THE SYSTEM SHALL show the ones that passed with a note that some drafts were left out.

## Requirement 4: Show the pass in the macro

**User story:** As an editor, I want to see where the AI pass stands, so that I know when its threats are in.

1. WHILE the pass is queued or running THE SYSTEM SHALL say that more threats are being drafted and check back every 5 seconds, up to 60 times.
2. WHEN the pass is done THE SYSTEM SHALL say how many threats it added and tag each AI threat **AI**.
3. WHEN the pass fails THE SYSTEM SHALL show a plain note that only the rule pack's threats are shown, and **Draft again** retries.
4. WHEN a pass runs again THE SYSTEM SHALL keep the reviews of AI threats it finds again and remove unreviewed AI threats it no longer finds.

## Requirement 5: Live AI on the demo site

**User story:** As Pavan, I want the AI pass to run live on the demo site, so that the demo shows it.

1. WHEN Forge LLM billing is on for the demo site THE SYSTEM SHALL complete a pass on the sample page. (Needs Pavan's yes: it spends money)

## Requirement 6: Slow AI or out of quota

**User story:** As an editor, I want Rebar to keep trying when the AI is slow or out of quota, so that a busy moment does not cost me the AI threats.

1. WHEN the AI is slow or out of quota THE SYSTEM SHALL skip the pass without retrying and say "AI pass skipped", with the rule pack's threats shown. (Decided 2026-12-09; replaces the background retry)
2. THE SYSTEM SHALL keep the cache, the one pass per page at a time, and the daily cap of 20 passes for every background attempt. (Moot: no background attempts, 2026-12-09)
3. WHEN a background attempt would add paid LLM calls THE SYSTEM SHALL not ship that behavior without Pavan's yes. (Moot: no background attempts, 2026-12-09)
