# Requirements: live pins

An open page updates without a reload when a story or a review changes, and the byline badge takes a color. Story status is already saved from Jira events ([jira-stories](../jira-stories/requirements.md)); the live part is built. Based on [product.md](../../../docs/product.md) and [architecture.md](../../../docs/architecture.md). product.md wins on any conflict.

## Requirement 1: Cards follow story status

**User story:** As a team watching the design page, I want a threat's story status to turn green when its story is done, so that the page shows progress live.

1. WHEN a linked story's status changes THE SYSTEM SHALL update the cards on an open page without a reload. Map chips count threats by severity, whatever their story status. (Built)
2. WHEN a live update is missed THE SYSTEM SHALL show the current status on the next load, from the saved status. (Built)

## Requirement 2: Two reviewers at once

**User story:** As one of two reviewers on a page, I want to see the other's decisions, so that we do not work against each other.

1. THE SYSTEM SHALL save each review action on its own. (Built)
2. WHEN another person changes a card THE SYSTEM SHALL refresh that card on every open page. (Built)

## Requirement 3: Byline badge color

**User story:** As anyone reading the page, I want the badge color to show risk at a glance, so that open high risks stand out.

1. WHEN a high or critical threat is open THE SYSTEM SHALL show the badge red. (Built)
2. WHEN only lower threats are open THE SYSTEM SHALL show the badge amber. (Built)
3. WHEN every accepted threat is done THE SYSTEM SHALL show the badge green. (Built)
4. WHEN the page changed since review THE SYSTEM SHALL show the badge grey. (With [second-look](../second-look/requirements.md): grey while a finished second look stands against the published model, with the counts kept)

## Requirement 4: Safe live updates

1. THE SYSTEM SHALL show live changes only to people who can read the page, through the same access checks as a load. (Built)
