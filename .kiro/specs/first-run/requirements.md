# Requirements: first run

A welcome screen, a sample page and settings, so a new site reaches its first threat model fast. Built in the first-run PR except the under-a-minute check on the demo site (1.3). Based on [product.md](../../../docs/product.md), [architecture.md](../../../docs/architecture.md) and [decisions.md](../../../docs/decisions.md). product.md wins on any conflict.

## Requirement 1: Welcome

**User story:** As someone who just installed Rebar, I want a guided start, so that I see a threat model within a minute.

1. WHEN a user opens Rebar from Apps THE SYSTEM SHALL show a welcome screen that asks for a Jira project and story type. (Built)
2. WHEN a user chooses **Try it on a sample design page** THE SYSTEM SHALL create the sample page and open it. (Built; not yet run on a site)
3. THE SYSTEM SHALL take a new site from install to its first map in under a minute. (Planned)

## Requirement 2: Settings

**User story:** As a Jira admin, I want site defaults for Rebar, so that teams do not set them on every page.

1. THE SYSTEM SHALL offer a settings page with the Jira project, story type, lowest severity that becomes a story (default Medium), and show dismissed by default. (Built)
2. WHEN a page has no Jira project of its own THE SYSTEM SHALL use the settings project. (Built; to confirm with Pavan, since decision 2026-11-11 gave each page its own project before settings existed)
3. WHEN stories are created THE SYSTEM SHALL skip accepted threats below the lowest severity setting and say how many were skipped. (Built)
4. WHEN a story type is set THE SYSTEM SHALL use it instead of the automatic pick. (Built)

## Requirement 3: Empty states and plain errors

**User story:** As a new user, I want every empty or failed state to say what to do, so that I am never stuck.

1. THE SYSTEM SHALL give every empty state a line on what to do next. (Built)
2. THE SYSTEM SHALL show every error as a plain sentence that says what happened and what to do. (Built)
