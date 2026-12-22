# Tasks: live pins

> This tasks.md is the source of truth for what is built in this area. The order of work across areas is in [../README.md](../README.md). On any conflict, [docs/product.md](../../../docs/product.md) wins.

After [threat-map](../threat-map/tasks.md), since both edit `static/map/src/App.tsx`.

- [x] 1. Saved story status shows on the next load; each review saves on its own (see [jira-stories](../jira-stories/tasks.md) task 5 and [core-draft](../core-draft/tasks.md) task 8).
  - _Requirements: 1.2, 2.1_
- [x] 2. Fact-check `@forge/realtime` manifest needs and channel scoping, and byline color support, on developer.atlassian.com.
  - _Requirements: 1.1, 3.1, 4.1_
- [x] 3. Add `@forge/realtime` and log it in docs/decisions.md.
  - _Requirements: 1.1_
- [x] 4. Publish a page message when a story status changes, with a unit test.
  - _Requirements: 1.1, 4.1_
- [x] 5. Publish a page message when a review changes, with a unit test.
  - _Requirements: 2.2, 4.1_
- [x] 6. The macro reloads through `loadDraft` on a message, so cards and pins update without a page reload.
  - _Requirements: 1.1, 2.2, 4.1_
- [x] 7. Byline badge red, amber or green from open threats, with unit tests.
  - _Requirements: 3.1, 3.2, 3.3_
- [x] 8. Byline badge grey after a page edit, with [second-look](../second-look/tasks.md).
  - _Requirements: 3.4_
