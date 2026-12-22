# Tasks: extraction pass

> This tasks.md is the source of truth for what is built in this area. The order of work across areas is in [../README.md](../README.md). On any conflict, [docs/product.md](../../../docs/product.md) wins.

Tasks 1 to 5 merged in PR #21; tasks 6 to 8 in the extraction-6-8 PR.

- [x] 1. Fact-check the Haiku model id and any `llm` manifest change on developer.atlassian.com (`claude-haiku-5-5`, no manifest change; docs/decisions.md).
  - _Requirements: 4.2_
- [x] 2. `prompts/extract-v1.ts` with the system model schema as a forced tool and the page in a marked data block (test `extract-pass`).
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 4.2_
- [x] 3. System model validator: drop uncited items and flows to unknown components, merge duplicates, with unit tests (`src/validate/system-model.ts`, test `extract-validate`).
  - _Requirements: 2.1, 2.2, 2.3_
- [x] 4. `component` and `flow` tables by a new migration, with store tests (`v011` to `v013`, test `system-model-store`).
  - _Requirements: 4.4_
- [x] 5. Run extraction in the background job as the app, cached by text hash and prompt version, counted against the daily cap (`src/extract/job.ts`, test `extract-job`). Shortcut: the cache key carries the drafting prompt version only, so a new extraction prompt reaches a page on its next text change.
  - _Requirements: 4.1, 4.3_
- [x] 6. More than 15 components asks which section to model, by page heading (`src/page/sections.ts`, `src/api/sections.ts`, `static/map/src/SectionPicker.tsx`, test `sections`). Shortcut: only top-level headings split the page.
  - _Requirements: 3.1_
- [x] 7. Draft per component with only its allowed STRIDE letters, each threat tied to its component (`prompts/draft-v2.ts`, `src/extract/parts.ts`, tests `parts`, `ai-validate`, `ai-pass`, `ai-job`). Tied by component name, no migration; rule-pack threats are tied too.
  - _Requirements: 5.1, 5.2, 5.3_
- [x] 8. Golden test: the refunds sample yields its six threats on named parts (test `golden-refunds`, mocked model answers).
  - _Requirements: 1.4, 5.2_
- [ ] 9. Live extraction on the demo site's sample page, after Pavan turns on LLM billing (needs Pavan's yes).
  - _Requirements: 6.1_
