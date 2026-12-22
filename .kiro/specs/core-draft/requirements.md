# Requirements: core draft

Drafting a threat model from a Confluence design page with the rule pack, reviewing each threat, and keeping it in Forge SQL. Based on [product.md](../../../docs/product.md), [architecture.md](../../../docs/architecture.md), [security.md](../../../docs/security.md) and the code on main. product.md wins on any conflict.

## Requirement 1: Draft from the page

**User story:** As someone who can edit a design page, I want Rebar to draft the threats the design brings, so that the team has a starting threat model in one click.

1. WHEN an editor chooses **Draft threat model** in the macro THE SYSTEM SHALL read the page as the user, turn its text into sentences numbered in page order (`s1`, `s2`, ...) and run the rule pack over them.
2. WHEN the rule pack raises a threat THE SYSTEM SHALL cite at least one and at most three source sentences, and SHALL raise no threat without a source sentence.
3. WHEN a page states a rule's control as in place THE SYSTEM SHALL not raise that rule's threat.
4. WHEN the sentence that names a control carries a negation, a doubt, a plan or a question THE SYSTEM SHALL keep the threat.
5. WHEN a threat is drafted THE SYSTEM SHALL compute its severity from the 3 by 3 likelihood and impact grid.
6. WHEN the page has no text THE SYSTEM SHALL save an empty draft with a note to describe the parts of the system and how data moves.
7. WHEN the page has fewer than 150 words THE SYSTEM SHALL allow the draft and add a note that short pages give thin drafts and what to add.
8. WHEN the macro sits on a page that is not saved THE SYSTEM SHALL ask the user to publish the page first.
9. WHEN the page is mostly a diagram image THE SYSTEM SHALL explain that Rebar reads text and what to add.
10. WHEN the page is not in English THE SYSTEM SHALL draft it and add a note that results may be weaker.
11. WHEN an editor chooses **Draft threat model** from the page menu THE SYSTEM SHALL start the same draft as the macro.

## Requirement 2: One threat card

**User story:** As a reviewer, I want every threat to look the same and show where it came from, so that I can judge it fast.

1. THE SYSTEM SHALL show each threat as one card with its title, STRIDE letter, severity, source quote and review status.
2. WHEN a user hovers the STRIDE letter THE SYSTEM SHALL show the question that letter asks.
3. THE SYSTEM SHALL render threat text as plain text, never as HTML or Markdown.
4. THE SYSTEM SHALL style the macro with Atlassian design tokens, so it supports dark mode.

## Requirement 3: Review each threat

**User story:** As someone who can edit the page, I want to accept or dismiss each threat, so that only reviewed threats move on.

1. WHEN an editor accepts a threat THE SYSTEM SHALL save it as accepted with the reviewer's account id and the time.
2. WHEN an editor dismisses a threat THE SYSTEM SHALL require one reason: not applicable, already handled, accepted risk, or duplicate.
3. WHEN an editor reopens a threat THE SYSTEM SHALL return it to draft.
4. WHEN a review decision is saved THE SYSTEM SHALL first append an event with the actor, action, status before and after, reason and time, and SHALL never edit or delete an event.
5. WHEN a review names a threat that is no longer on the page THE SYSTEM SHALL say so and ask for a reload.
6. WHEN a review request is not well formed THE SYSTEM SHALL refuse it with a plain message.

## Requirement 4: Draft again keeps reviews

**User story:** As a reviewer, I want my decisions to survive a new draft, so that I never review the same threat twice.

1. THE SYSTEM SHALL keep one saved model per page, keyed by page id.
2. WHEN a page is drafted again THE SYSTEM SHALL keep the review of every threat the new draft finds again.
3. WHEN a new draft no longer finds an unreviewed threat THE SYSTEM SHALL remove it.
4. WHEN a new draft no longer finds a reviewed threat THE SYSTEM SHALL keep it, marked as no longer current, with the quotes it had.

## Requirement 5: Page access

**User story:** As a page owner, I want Rebar to follow the page's own permissions, so that it never shows or changes more than a user could.

1. THE SYSTEM SHALL take the page from the invocation context, never from the caller's payload.
2. THE SYSTEM SHALL read pages as the user.
3. WHEN the user cannot read the page THE SYSTEM SHALL show Confluence's refusal as a message and no threats.
4. WHEN the user can read but not edit the page THE SYSTEM SHALL show the threats read only, without draft or review buttons, and SHALL refuse draft and review calls on the server.
5. WHEN the user is not signed in THE SYSTEM SHALL ask them to sign in.

## Requirement 6: Store

**User story:** As the app, I want my schema ready and safe to repeat, so that the first user never waits and a retry never breaks data.

1. WHEN the app is installed or upgraded THE SYSTEM SHALL apply pending schema migrations.
2. WHEN a store call finds a table missing THE SYSTEM SHALL apply the migrations and retry the call once.
3. THE SYSTEM SHALL keep every migration idempotent and SHALL add a new migration rather than edit a shipped one.
4. WHEN the app is uninstalled THE SYSTEM SHALL lose access to its data. Forge hosted storage keeps it for 28 days after the uninstall and does not restore it to a reinstall on its own, so a reinstall starts fresh.
