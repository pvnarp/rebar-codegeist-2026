# Requirements: extraction pass

AI pass 1 turns the page sentences into a system model: parts, flows, trust boundaries and assumptions. Nothing here is built. Based on [product.md](../../../docs/product.md), [architecture.md](../../../docs/architecture.md) and [security.md](../../../docs/security.md). product.md wins on any conflict.

## Requirement 1: Extract the system model

**User story:** As a reviewer, I want Rebar to find the parts of the system and how data moves, so that threats are drawn on a map of the real design.

1. WHEN a page is drafted THE SYSTEM SHALL extract components, each with an element type (external entity, process or data store) and a trust zone.
2. THE SYSTEM SHALL extract flows between components, each saying whether it crosses a trust boundary.
3. THE SYSTEM SHALL extract assets and assumptions.
4. THE SYSTEM SHALL tie every extracted item to the sentence ids it comes from.
5. WHEN the page does not state something the model needs THE SYSTEM SHALL record it as an assumption, not as a fact.

## Requirement 2: Check the model

**User story:** As a reviewer, I want only parts the page supports, so that a wrong part does not spoil the threats after it.

1. WHEN an item has no citation or cites an unknown sentence THE SYSTEM SHALL drop it.
2. WHEN a flow names an unknown component THE SYSTEM SHALL drop it.
3. WHEN two items are duplicates THE SYSTEM SHALL merge them.

## Requirement 3: Pages with several systems

**User story:** As an editor of a long page, I want to pick the section to model, so that the map stays readable.

1. WHEN the model has more than 15 components THE SYSTEM SHALL ask which section to model, using the page headings.

## Requirement 4: Run safely and cheaply

**User story:** As the app owner, I want extraction bounded like the drafting pass, so that cost and injection risk stay controlled.

1. THE SYSTEM SHALL run extraction in a background job, as the app, on stored sentences only.
2. THE SYSTEM SHALL use a versioned prompt, a forced output tool and a marked data block, as the drafting pass does.
3. THE SYSTEM SHALL cache by text hash and prompt version, and count each run against the daily cap.
4. THE SYSTEM SHALL store components and flows in Forge SQL, added by migration.

## Requirement 5: Draft per part

**User story:** As a reviewer, I want threats asked only where they fit, so that the draft has fewer wrong letters.

1. WHEN drafting a component THE SYSTEM SHALL ask only the STRIDE letters its element type allows, using only its cited sentences.
2. THE SYSTEM SHALL tie each threat to its component.
3. WHEN a threat's STRIDE letter does not fit its element type THE SYSTEM SHALL drop it.

## Requirement 6: Live run

1. WHEN Forge LLM billing is on THE SYSTEM SHALL complete extraction on the sample page on the demo site. (Needs Pavan's yes: it spends money)
