# Requirements: threat map

The macro draws the system model as a map, with a chip on each part that counts its threats by severity. Only the "before" state is built. Based on [product.md](../../../docs/product.md) and [architecture.md](../../../docs/architecture.md). product.md wins on any conflict.

## Requirement 1: Before a draft

**User story:** As an editor, I want to know what the button does, so that I draft with confidence.

1. WHEN a page has no threat model THE SYSTEM SHALL show one **Draft threat model** button and a line on what happens.
2. WHEN a viewer who cannot edit opens a page with no model THE SYSTEM SHALL say someone who can edit the page can draft one.

## Requirement 2: During a draft

**User story:** As an editor, I want to see progress, so that I know the draft is working.

1. WHILE a draft runs THE SYSTEM SHALL show four progress steps, with boxes appearing as soon as parts are known. (Built)

## Requirement 3: After a draft

**User story:** As a reviewer, I want to see the system and where its risks are, so that I review the riskiest parts first.

1. WHEN a model is ready THE SYSTEM SHALL draw boxes for components, arrows for flows and dashed lines for trust boundaries. (Built)
2. THE SYSTEM SHALL show a chip on each part that counts its threats by severity, whatever their story status, with the dismissed last. (Built)
3. WHEN a viewer cannot edit the page THE SYSTEM SHALL show the map read only. (Built)

## Requirement 4: Top bar

**User story:** As a reviewer, I want counts and controls in one place, so that I can move to review fast.

1. THE SYSTEM SHALL show threat counts, a **Review** button and a **Show dismissed** toggle in the top bar. (Built)
2. THE SYSTEM SHALL hide dismissed threats until **Show dismissed** is on. (Built)

## Requirement 5: Platform fit

1. THE SYSTEM SHALL lay the map out with a plain JavaScript library, because Custom UI cannot run WebAssembly. (Built)
2. THE SYSTEM SHALL use Atlassian design tokens, so the map supports dark mode. (Built)
3. WHEN a new npm package is added THE SYSTEM SHALL have it logged in docs/decisions.md with its exact version and why. (Built)
