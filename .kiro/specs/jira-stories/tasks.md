# Tasks: Jira stories

> This tasks.md is the source of truth for what is built in this area. The order of work across areas is in [../README.md](../README.md). On any conflict, [docs/product.md](../../../docs/product.md) wins.

- [x] 1. Set a page's Jira project and optional epic, checked as the user (`src/api/jira-target.ts`, tests `jira-api`, `jira-store`).
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
- [x] 2. Create one story per accepted threat without one, as the user, at most 20 per click within 15 seconds, each saved as Jira creates it (`src/api/create-stories.ts`, test `jira-api`).
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.8_
- [x] 3. Plain-text story summary and description with a page link (`src/jira/story-body.ts`, test `story-body`).
  - _Requirements: 2.5_
- [x] 4. Pick the issue type and set the `rebar` property; say which project refused (`src/jira/issues.ts`, test `jira-issues`).
  - _Requirements: 2.6, 2.7, 2.9_
- [x] 5. Save story status from issue events by issue id, and catch up hourly as the app (`src/sync/stories.ts`, test `sync`).
  - _Requirements: 3.1, 3.3, 3.6_
- [x] 6. A deleted story frees its threat for a new story (`forgetStory`, tests `sync`, `jira-store`).
  - _Requirements: 3.2_
- [x] 7. Cards show the story key, linked to Jira, and its status (`static/map/src/ThreatCard.tsx`; no UI test).
  - _Requirements: 3.4_
- [x] 8. Byline badge with open counts from the store, opening the threat model in a dialog (`src/api/byline.ts`, test `sync`).
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_
- [x] 9. "Why this story exists" panel, found by issue id, shown only to people who can read the page (`src/api/story-origin.ts`, test `story-origin`).
  - _Requirements: 5.1, 5.2, 5.3, 5.4_
- [x] 10. A story moved to Done by hand turns its threat done on the card and in the badge (covered by tasks 5 and 8).
  - _Requirements: 6.2_
- [ ] 11. Pavan: connect GitHub for Jira on the demo site and add the automation rule "pull request merged, then move to Done".
  - _Requirements: 6.1_
- [ ] 12. On the demo site, a merged pull request turns its story Done and its card done.
  - _Requirements: 6.1, 6.2_
- [x] 13. Create the rest when Jira refuses some stories, list each failure and offer **Open in Jira** (`StoryRefused` in `src/jira/issues.ts`, `src/api/create-stories.ts`, `RefusedList` in `static/map/src/StoriesPanel.tsx`; test `jira-api`, `jira-issues`).
  - _Requirements: 2.10_
- [x] 14. Card links use the issue id, so a moved story is followed (`static/map/src/links.ts`, `ThreatCard.tsx`, `loadStories`; tests `links`, `jira-store`). Not checked on a site.
  - _Requirements: 3.5_
- [x] 15. The 403 message names who can fix it: the project lead, read as the user, and a Jira admin (`cannotCreate` in `src/jira/issues.ts`, test `jira-issues`).
  - _Requirements: 2.9_
- [x] 16. Story panel shows the threat's part on a small map (`src/api/story-origin.ts`, `currentModel` in `src/api/macro-context.ts`, `PartMap` in `static/map/src/StoryOriginPanel.tsx`; test `story-origin`, no UI test).
  - _Requirements: 5.5_
- [x] 17. Who accepted the threat: no new scope (Pavan, 2026-12-09). The story description says "Accepted by @person on YYYY-MM-DD" through a Jira mention (`storyDescription`, test `story-body`).
  - _Requirements: 5.6_
