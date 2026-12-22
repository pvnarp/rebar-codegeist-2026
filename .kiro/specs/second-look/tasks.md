# Tasks: second look

> This tasks.md is the source of truth for what is built in this area. The order of work across areas is in [../README.md](../README.md). On any conflict, [docs/product.md](../../../docs/product.md) wins.

- [x] 1. Fact-check the page update and delete trigger events and payloads on developer.atlassian.com.
  - _Requirements: 1.1, 4.1_
- [x] 2. Drift diff of two system models, components by name and type and flows by their ends, with unit tests.
  - _Requirements: 1.1_
- [x] 3. Page update trigger extracts the new version as the app and saves the drift, results kept as drafts.
  - _Requirements: 1.2, 1.3_
- [x] 4. Banner and a grey dotted outline for changed parts; a note on threats whose sentence was removed.
  - _Requirements: 2.1, 2.2_
- [x] 5. **Check the changed parts** drafts only for those parts and leaves reviewed threats on unchanged parts alone, with a test.
  - _Requirements: 3.1, 3.2_
- [x] 6. Won't do (Pavan, 2026-12-09): no page delete cleanup and no `write:confluence-content` scope. `deletePageData` and `onPageDeleted` stay built, tested and unwired.
  - _Requirements: 4.1_
- [x] 7. Move the model call out of the update trigger (25 s at best) to the `ai-draft` queue consumer; the trigger only records the edit, takes the cap run and queues it, with tests.
  - _Requirements: 1.2, 1.3_
- [x] 8. The card shows a look that is comparing or failed, and updates when it ends; stale looks read as failed; one log line per trigger return; read again when the page is older than the event, with tests.
  - _Requirements: 2.3, 2.4, 2.5, 2.6, 2.7, 2.8_
- [x] 9. Real edits: redraw only the reviewed section, compare up to 20 parts, reuse the reviewed names, and align the redraw to the reviewed model by name and cited sentences before the diff, with tests. Not yet checked on a site.
  - _Requirements: 1.4, 1.5, 1.6_
