# Tasks: AI pass

> This tasks.md is the source of truth for what is built in this area. The order of work across areas is in [../README.md](../README.md). On any conflict, [docs/product.md](../../../docs/product.md) wins.

- [x] 1. Queue one pass per draft, skipped when cached, busy or over the daily cap of 20; a queue failure never fails the draft (`src/draft/ai-job.ts`, `src/store/ai-jobs.ts`, tests `ai-job`, `ai-store`).
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
- [x] 2. Run the pass from the queue consumer as the app, on stored sentences only, with the forced `record_threats` tool and one retry (`src/draft/ai-pass.ts`, `prompts/draft-v1.ts`, test `ai-pass`).
  - _Requirements: 2.1, 2.2, 2.3, 2.4_
- [x] 3. Skip an old pass. Current code never retries a failed one, as Pavan decided on 2026-12-09 (see task 10) (`runAiPass`, test `ai-job`).
  - _Requirements: 2.5, 2.6_
- [x] 4. Check every AI threat: fields, citations, key words, duplicates, grid severity, four per part and sixteen in all (`src/validate/ai-threats.ts`, test `ai-validate`).
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_
- [x] 5. Macro shows the pass: progress line, polling every 5 seconds up to 60 times, count when done, note when failed, **AI** tag (`static/map/src/App.tsx`, `ThreatCard.tsx`; no UI test).
  - _Requirements: 4.1, 4.2, 4.3_
- [x] 6. A new pass keeps reviews of AI threats it finds again and removes unreviewed ones it no longer finds (`finishAiPass`, test `ai-store`).
  - _Requirements: 4.4_
- [x] 7. Show a note when the checks dropped some AI threats: `finishAiPass` saves it in `ai_job.message`, `AiLine` shows it under the count (`src/store/ai-jobs.ts`, `static/map/src/App.tsx`, tests `ai-store`, `ai-job`).
  - _Requirements: 3.6_
- [x] 8. Pavan: turn on Forge LLM billing for the demo site.
  - _Requirements: 5.1_
- [x] 9. A live AI pass completes on the sample page on the demo site ([results](../../../docs/evidence/results.md), 2026-12-19).
  - _Requirements: 5.1_
- [x] 10. Won't do (Pavan, 2026-12-09): no background retry when the AI is slow or out of quota. The pass is skipped and the macro says "AI pass skipped" with the rule pack's threats.
  - _Requirements: 6.1, 6.2, 6.3_
