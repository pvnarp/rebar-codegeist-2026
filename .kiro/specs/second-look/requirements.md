# Requirements: second look

When the page changes, Rebar marks what changed and drafts only for those parts. Based on [product.md](../../../docs/product.md), [architecture.md](../../../docs/architecture.md) and [security.md](../../../docs/security.md). product.md wins on any conflict.

## Requirement 1: Notice a page edit

**User story:** As a reviewer, I want Rebar to notice a design change, so that the threat model does not go stale.

1. WHEN a page with a threat model is updated THE SYSTEM SHALL extract the new version and compare it with the reviewed model: components by name and type, flows by their ends.
2. THE SYSTEM SHALL run this job as the app, reading only the triggering version, and keep its results as drafts until reviewed.
3. WHEN a page is drafted again with the same text THE SYSTEM SHALL use the cached result; a changed page goes to the second look.
4. WHEN the reviewed model was drawn for one section THE SYSTEM SHALL redraw only that section of the edited page, found by its sentences, and WHEN that section is gone THE SYSTEM SHALL say it couldn't compare the page.
5. THE SYSTEM SHALL compare a redraw of up to 20 parts with any ready reviewed model; a first draft still stops at 15.
6. THE SYSTEM SHALL list only what the edit changed, not how the redraw worded it: it gives the redraw the reviewed part names to reuse, then matches parts by name and then by the sentences they cite before it calls one new or removed, and does the same for flows.

## Requirement 2: Show what changed

**User story:** As a reviewer, I want to see what changed, so that I review only that.

1. WHEN parts changed THE SYSTEM SHALL show a banner such as "2 parts changed since review" and grey pins on new, removed and changed parts.
2. WHEN a threat's cited sentence was removed THE SYSTEM SHALL add a note to that threat.
3. WHILE a second look is queued or running THE SYSTEM SHALL show one line on the summary card: "Rebar is comparing the edited page with its threat model."
4. WHEN a second look failed, or the edited page had too many parts, THE SYSTEM SHALL show the saved message on the summary card.
5. WHEN a second look was queued or running for 15 minutes or more THE SYSTEM SHALL show it as failed.
6. WHEN a second look is queued, finishes or fails THE SYSTEM SHALL tell the open macro, so the card updates with no reload.
7. THE SYSTEM SHALL log one line with the page id and the reason at every return of the page update trigger and the queued look, with no page text.
8. WHEN the app reads an older page version than the event names THE SYSTEM SHALL wait and read again a few times, then log that it gave up.

## Requirement 3: Check the changed parts

**User story:** As a reviewer, I want new threats only for changed parts, so that my earlier review stands.

1. WHEN an editor chooses **Check the changed parts** THE SYSTEM SHALL draft threats for those parts only.
2. THE SYSTEM SHALL never change reviewed threats on unchanged parts.

## Requirement 4: Clean up

1. WHEN a page is deleted THE SYSTEM SHALL delete its stored threat model. (From security.md: cleanup comes with the page triggers)
