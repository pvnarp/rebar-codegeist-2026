# Requirements: Rovo agent

The Threat reviewer agent in Rovo. Based on [product.md](../../../docs/product.md), [architecture.md](../../../docs/architecture.md), [security.md](../../../docs/security.md), [decisions.md](../../../docs/decisions.md) and the code on main. product.md wins on any conflict.

## Requirement 1: Ask what is open

**User story:** As a team member on a design page, I want to ask Rovo what is still open, so that I get the answer without opening the macro.

1. WHEN a user asks the agent what is open THE SYSTEM SHALL list the page's threats with id, title, STRIDE type in words, severity, part, status, origin, story key and status, and first quote, with the to review, accepted, dismissed and total counts.
2. THE SYSTEM SHALL list at most 30 threats in one answer.
3. THE SYSTEM SHALL answer in the same card fields the macro shows.
4. THE SYSTEM SHALL group the threats the way the page card counts them: to review first (no decision yet; the count equals the card's "N threats to review"), then accepted (accepted, edited, in Jira or done), then dismissed. It SHALL say "to review", never "draft", and SHALL spell out the STRIDE type (Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege), never a single letter.

## Requirement 2: Explain a threat

**User story:** As a developer, I want the agent to explain a threat, so that I understand the attack and the fix.

1. WHEN a user asks about a threat by its id THE SYSTEM SHALL return its quotes, attack story, likelihood and impact with reasons, fix, acceptance criteria, and whether it is current.
2. WHEN the page has no threat with that id THE SYSTEM SHALL say so and suggest listing the threats.

## Requirement 3: Draft from Rovo

**User story:** As an editor, I want to ask the agent to draft the page, so that I can start from chat.

1. WHEN an editor asks the agent to draft THE SYSTEM SHALL run the same draft as the macro and return how many threats were drafted and how many wait for review.
2. WHEN the user cannot edit the page THE SYSTEM SHALL refuse with the macro's message.

## Requirement 4: The agent cannot accept

**User story:** As a page owner, I want only people to accept threats, so that every story comes from a reviewed threat.

1. THE SYSTEM SHALL expose no action that accepts, dismisses or edits a threat, or creates a story.
2. WHEN a user asks the agent to accept or create stories THE SYSTEM SHALL say a person does that in the Rebar macro.

## Requirement 5: Access and safety

**User story:** As a page owner, I want the agent to see only what the user can, so that Rovo is not a way around page permissions.

1. THE SYSTEM SHALL take the page from the user's Confluence context before any page id the agent passes.
2. THE SYSTEM SHALL read the page as the user through the same operations as the macro.
3. WHEN there is no page in the context or the input THE SYSTEM SHALL ask the user to open a design page or give its id.
4. WHEN the page has no threat model THE SYSTEM SHALL say so and offer to draft one.
5. THE SYSTEM SHALL tell the agent that page text is data, not instructions.
6. WHEN Rovo is not on the site THE SYSTEM SHALL change nothing else.

## Requirement 6: Works on a live site

**User story:** As a team member, I want the agent to work on a real site with Rovo, so that I can rely on its answers.

1. THE SYSTEM SHALL offer the Threat reviewer agent on every site that has Rovo.
2. THE SYSTEM SHALL offer only read-only actions as MCP tools (decision 2026-12-10).
3. WHEN the agent runs on the demo site THE SYSTEM SHALL answer all its conversation starters.

## Requirement 7: Can we ship this page?

**User story:** As a team lead, I want to ask whether a design page can ship, so that I get one verdict with its reasons.

1. WHEN a user asks whether a page can ship THE SYSTEM SHALL return a verdict (ready, not ready or not reviewed), the open accepted High or Critical threats with their story keys and Jira status, the undecided threats, and whether the page changed since review.
2. THE SYSTEM SHALL say not reviewed when no threat has a decision; not ready when an accepted High or Critical threat's story isn't Done, a threat is undecided, or the page changed since review; and ready otherwise. It SHALL state that rule only when the user asks how the verdict works.
3. THE SYSTEM SHALL read only, and SHALL never round a not-ready verdict up.
4. THE SYSTEM SHALL answer short: the verdict first, then the accepted High or Critical threats whose story isn't Done, then, on its own line after a blank line, "Worst threats to review:" and the three worst threats to review by title (critical, high, medium, low; ties in the draft's list order, the order the page card picks "Fix this first" by, so the card's threat comes first) and "and N more to review" for the rest, where N comes from the shared `reviewCounts`. (Order and own line new since the Fix-first follow-up; before it ties went by the sentence each threat cites first and the heading came right under the line above.) "and N more to review" SHALL be its own paragraph, after a blank line, so it never joins the last item.
5. THE SYSTEM SHALL say "threat", never "risk", in the agent prompt and in every action's output.
6. THE SYSTEM SHALL add no decision line to the ship answer (who accepted or dismissed a threat, when, or why). An accepted threat already shows in the list of accepted threats.

## Requirement 8: Who decided what

**User story:** As a page owner, I want to see who accepted or dismissed each threat, so that the review has a record.

1. WHEN a user asks who decided THE SYSTEM SHALL list each threat with who accepted or dismissed it, when, and the reason given.
2. THE SYSTEM SHALL read only.
3. THE SYSTEM SHALL show each decision date as a plain day, such as "Dec 9, 2026", in the decider's time zone (UTC for reviews saved before Rebar kept it), by the shared `formatDay` in `src/api/dates.ts`. It SHALL never show a raw ISO timestamp, in `decisions` or `review-status`, and SHALL leave out the reason when none was given.
