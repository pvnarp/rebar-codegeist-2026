# Tasks: first run

> This tasks.md is the source of truth for what is built in this area. The order of work across areas is in [../README.md](../README.md). On any conflict, [docs/product.md](../../../docs/product.md) wins.

- [x] 1. Fact-check whether creating a page needs `write:page:confluence`, and the two modules' options, on developer.atlassian.com.
  - _Requirements: 1.2, 2.1_
- [x] 2. `settings` table by a new migration, with store tests.
  - _Requirements: 2.1_
- [x] 3. Settings page as `jira:adminPage`: project, story type, lowest severity (default Medium), show dismissed by default.
  - _Requirements: 2.1_
- [x] 4. Stories use the settings project when a page has none, the set story type, and skip threats below the lowest severity, with unit tests.
  - _Requirements: 2.2, 2.3, 2.4_
- [x] 5. Welcome as `confluence:globalPage`: pick a Jira project and story type. They go to the sample page.
  - _Requirements: 1.1_
- [x] 6. **Try it on a sample design page** creates and opens the sample page.
  - _Requirements: 1.2_
- [x] 7. Empty states and plain errors on the new screens.
  - _Requirements: 3.1, 3.2_
- [ ] 8. Install to first map in under a minute on the demo site.
  - _Requirements: 1.3_
