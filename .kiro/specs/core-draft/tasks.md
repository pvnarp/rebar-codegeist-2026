# Tasks: core draft

> This tasks.md is the source of truth for what is built in this area. The order of work across areas is in [../README.md](../README.md). On any conflict, [docs/product.md](../../../docs/product.md) wins.

- [x] 1. Read a page as the user and turn its ADF into numbered sentences (`src/page/`, tests `adf-text`, `sentences`, `read-page`).
  - _Requirements: 1.1, 5.2_
- [x] 2. Rule pack of six rules, each threat citing one to three sentences (`src/draft/rules.ts`, `rule-pack.ts`, test `rule-pack`).
  - _Requirements: 1.2_
- [x] 3. Keep a threat unless the page states its control as in place (`src/draft/control.ts`, tests `control`, `control-scope`).
  - _Requirements: 1.3, 1.4_
- [x] 4. Severity from the 3 by 3 grid (`src/draft/severity.ts`, test `severity`).
  - _Requirements: 1.5_
- [x] 5. No-text and short-page notes, and the publish-first message (`src/api/draft-threats.ts`, `macro-context.ts`, tests `draft-threats`, `macro-api`).
  - _Requirements: 1.6, 1.7, 1.8_
- [x] 6. Forge SQL schema applied on install and upgrade, retried once on a missing table (`src/store/schema.ts`, test `schema`).
  - _Requirements: 6.1, 6.2, 6.3, 6.4_
- [x] 7. Save a draft per page that keeps reviews of threats it finds again and marks dropped reviewed ones as not current (`src/store/drafts.ts`, test `store`).
  - _Requirements: 4.1, 4.2, 4.3, 4.4_
- [x] 8. Accept, dismiss with one of four reasons, and reopen, each logged as an append-only event first (`src/store/reviews.ts`, `src/api/review-threat.ts`, tests `store`, `macro-api`).
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_
- [x] 9. Page from the context only; read as the user; edit needed to draft or review (`src/api/macro-context.ts`, test `macro-api`).
  - _Requirements: 5.1, 5.3, 5.4, 5.5_
- [x] 10. Macro cards with title, STRIDE letter and its question on hover, severity, quote and status, as plain text with design tokens; read-only for viewers (`static/map/src/`; no UI test).
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 5.4_
- [x] 11. Note for a page that is mostly a diagram image: under 150 words with an image or diagram macro (`countImages` in `src/page/adf-text.ts`, `draftFromPage`, test `draft-threats`).
  - _Requirements: 1.9_
- [x] 12. Note for a page that is not in English, from a local script and common-word check; the draft still runs (`src/page/language.ts`, `draftFromPage`, test `draft-threats`).
  - _Requirements: 1.10_
- [x] 13. Page menu action that starts the same draft as the macro (`confluence:contentAction` `rebar-page-action`, shown only to people with EDIT on the page, no new scope; opens resource `map`, whose `App` calls `draftThreats` on open; add a Codex review). No UI test.
  - _Requirements: 1.11_
