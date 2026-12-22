# Tasks: Rovo agent

> This tasks.md is the source of truth for what is built in this area. The order of work across areas is in [../README.md](../README.md). On any conflict, [docs/product.md](../../../docs/product.md) wins.

- [x] 1. `list-threats` action: up to 30 threats in card fields, with to review, accepted, dismissed and total counts (`src/api/rovo.ts`, test `rovo`).
  - _Requirements: 1.1, 1.2, 1.3_
- [x] 2. `explain-threat` action: one threat in full, or a message for an unknown id (test `rovo`).
  - _Requirements: 2.1, 2.2_
- [x] 3. `draft-threats` action through the macro's draft, edit access required (test `rovo`).
  - _Requirements: 3.1, 3.2_
- [x] 4. Page from the user's context before the input, read as the user, with messages for no page and no draft (test `rovo`).
  - _Requirements: 5.1, 5.2, 5.3, 5.4_
- [x] 5. Threat reviewer agent in `manifest.yml` with its prompt, five starters led by "Can we ship this page?", no accept action, and page text treated as data.
  - _Requirements: 4.1, 4.2, 5.5, 5.6, 6.1, 6.2_
- [x] 6. Pavan: provide a demo site with Rovo.
  - _Requirements: 6.3_
- [ ] 7. The agent answers all its conversation starters on the demo site.
  - _Requirements: 6.3_
- [x] 8. `ship-check` action: verdict, reasons and rule, read only; an edited page is never ready (PR #44, PR #53, test `rovo`).
  - _Requirements: 7.1, 7.2, 7.3_
- [x] 9. `decisions` action: who decided each threat, when and why, read only (PR #44, test `rovo`).
  - _Requirements: 8.1, 8.2_
- [x] 10. `list-threats` and the agent prompt group threats as the page card does: to review, then accepted, then dismissed, counted by the shared `reviewCounts` (`src/api/types.ts`) the card's headline uses. Status says "to review", not "draft"; the STRIDE type is in words for `list-threats`, `explain-threat` and `threat-stories` (test `rovo`, "on the Event pipeline sample").
  - _Requirements: 1.1, 1.4_
- [x] 11. `ship-check` returns a short `answer`: verdict, then accepted High or Critical threats whose story isn't Done, then the three worst threats to review and "and N more to review". The prompt gives that answer as it is and states the rule only when asked. Ship-check, the prompt and the actions say "threat", never "risk" (test `rovo`, "the short ship answer on the Event pipeline sample").
  - _Requirements: 7.2, 7.4, 7.5_
- [x] 12. The ship answer names the worst threats to review in the page card's order: `openWorstFirst` in `src/api/types.ts` is shared by `shipCheckAction` and the card's `worstOpenThreat`, so the card's "Fix this first" is listed first. "Worst threats to review:" sits on its own line after a blank line, out of the list above it. The prompt says both (test `rovo`, "names first the threat the page card says to fix first" and "puts 'Worst threats to review:' on its own line").
  - _Requirements: 7.4_
- [x] 13. The ship answer has no decision line, and "and N more to review." is its own paragraph after a blank line; the prompt says both. `decisions` and `review-status` give each date as a plain day by `formatDay` in the decider's zone, and `decisions` leaves out an empty reason; the prompt says so (test `rovo`, "puts 'and N more to review.' in its own paragraph", "has no decision line" and "decision dates on the Event pipeline sample").
  - _Requirements: 7.4, 7.6, 8.3_
