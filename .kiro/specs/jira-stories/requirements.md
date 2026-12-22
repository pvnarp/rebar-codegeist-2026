# Requirements: Jira stories

Accepted threats become Jira stories, their status flows back to the page, and each story explains why it exists. Based on [product.md](../../../docs/product.md), [architecture.md](../../../docs/architecture.md), [security.md](../../../docs/security.md) and the code on main. product.md wins on any conflict.

## Requirement 1: Where a page's stories go

**User story:** As someone who can edit the page, I want to choose the Jira project and epic for its stories, so that they land with the feature's work.

1. WHEN a page has no Jira project set THE SYSTEM SHALL ask for a project key before it offers **Create stories**.
2. WHEN an editor enters a project key THE SYSTEM SHALL trim and upper-case it, check its form, check the user can see the project, and save it for the page.
3. WHEN an editor enters an epic key THE SYSTEM SHALL require it to be in the same project.
4. WHEN the epic is left empty THE SYSTEM SHALL create stories without an epic.
5. WHEN the user cannot see the project THE SYSTEM SHALL say which project and to ask a Jira admin for access.

## Requirement 2: Create stories

**User story:** As someone who can edit the page, I want accepted threats turned into Jira stories, so that the fixes get planned.

1. WHEN an editor chooses **Create stories** THE SYSTEM SHALL create one story, as the user, for each accepted threat that has none, under the epic if one is set.
2. THE SYSTEM SHALL show the number of stories it will create on the button.
3. THE SYSTEM SHALL create at most 20 stories per click and start no new story after 15 seconds, and SHALL say how many are left.
4. WHEN Jira creates a story THE SYSTEM SHALL save it at once, so a retry never creates a second story for the same threat.
5. THE SYSTEM SHALL write the summary from the threat title and the description from the source sentences, attack story, fix, acceptance criteria and a link to the page, all as plain text.
6. THE SYSTEM SHALL use the project's Story type, else Task, else its first standard type.
7. THE SYSTEM SHALL set the empty `rebar` issue property on every story it creates.
8. WHEN every accepted threat already has a story THE SYSTEM SHALL say so.
9. WHEN Jira refuses because the user cannot create issues THE SYSTEM SHALL say which project and who can fix it: the project lead, when Jira gives one, and a Jira admin.
10. WHEN Jira refuses some stories, such as for required fields Rebar does not fill, THE SYSTEM SHALL create the rest, list each failure and offer **Open in Jira**.

## Requirement 3: Story status

**User story:** As a reviewer, I want each card to show its story's status, so that I see what is fixed without opening Jira.

1. WHEN a Rebar story is updated THE SYSTEM SHALL save its status category and name by issue id, and SHALL spend one indexed read on any other issue.
2. WHEN a Rebar story is deleted THE SYSTEM SHALL forget it, so its threat is accepted again and counted by the create button.
3. THE SYSTEM SHALL re-read up to 100 unfinished stories as the app every hour, and SHALL never forget a story because the catch-up could not find it.
4. THE SYSTEM SHALL show each card's story key, linked to Jira, and its status.
5. WHEN a story moves to another project THE SYSTEM SHALL follow it, with links that use the issue id.
6. THE SYSTEM SHALL read only status in the jobs that run as the app.

## Requirement 4: Byline badge count

**User story:** As anyone reading the page, I want to see how many threats and stories the page has and whether any are open, so that I know if the design's threats are handled.

1. WHEN a page renders THE SYSTEM SHALL count the page's threats and stories in the byline title, such as "12 threats, 3 stories", and show what is open only in the dot's color and the tooltip, where open means accepted with no story or a story not done.
2. WHEN every accepted threat's story is done THE SYSTEM SHALL show a green dot and say so in the tooltip.
3. WHEN the page has no threats THE SYSTEM SHALL show "Threat model".
4. WHEN a user clicks the badge THE SYSTEM SHALL open the threat model in a dialog.
5. THE SYSTEM SHALL compute the counts from the store and write nothing to the page.

## Requirement 5: Why this story exists

**User story:** As a developer assigned a story, I want to see the threat behind it, so that I understand what to fix.

1. WHEN a user views a Rebar story THE SYSTEM SHALL show the "Why this story exists" panel with the threat card, its quotes, the date it was accepted and a link to the page.
2. THE SYSTEM SHALL show the panel only on issues with the `rebar` property, and SHALL find the threat from its own record by issue id, never from the property.
3. WHEN the viewer cannot read the page THE SYSTEM SHALL say so and not show the threat.
4. WHEN Rebar has no record of the issue, or the threat is gone, THE SYSTEM SHALL say so.
5. THE SYSTEM SHALL show the threat's part on a small map.
6. THE SYSTEM SHALL show who accepted the threat, as a Jira mention and the accept date in the story description, with no new scope. (Decided 2026-12-09)

## Requirement 6: The merge closes the loop

**User story:** As a team, I want a merged fix to turn the threat done, so that the page shows the real state.

1. WHEN a pull request with the story key in its branch name merges on a code host linked to Jira, and a Jira automation rule moves the story to Done, THE SYSTEM SHALL show the threat as done. (Site setup by Pavan)
2. WHEN no code host is linked THE SYSTEM SHALL treat a story moved to Done by hand the same way.
