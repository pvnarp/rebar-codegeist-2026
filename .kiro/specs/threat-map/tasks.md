# Tasks: threat map

> This tasks.md is the source of truth for what is built in this area. The order of work across areas is in [../README.md](../README.md). On any conflict, [docs/product.md](../../../docs/product.md) wins.

Merge [extraction](../extraction/tasks.md) first; the layout can start on a fixture.

- [x] 1. Before a draft: one **Draft threat model** button with a line on what happens, and a message for viewers (`static/map/src/App.tsx`).
  - _Requirements: 1.1, 1.2_
- [x] 2. Add a layout library (dagre or elkjs) and log it in docs/decisions.md. `@dagrejs/dagre` 3.1.4.
  - _Requirements: 5.1, 5.3_
- [x] 3. Return components and flows with the draft from `loadDraft` (`MacroState.model`, only when made from the drafted text; tests in `macro-api`).
  - _Requirements: 3.1_
- [x] 4. Draw boxes, arrows and dashed trust boundaries with design tokens, with a unit test for the layout input (`static/map/src/ThreatMap.tsx`, `map.ts`, test `map`).
  - _Requirements: 3.1, 5.2_
- [x] 5. Pin each part with its worst open threat's color, with a unit test for the color function (test `map`). Grey waits for [second-look](../second-look/tasks.md) task 4; threats match parts by name until [extraction](../extraction/tasks.md) task 7.
  - _Requirements: 3.2_
- [x] 6. Top bar with counts, **Review** and **Show dismissed**; dismissed hidden by default. **Review** picks the next threat to review on the cards until the full-screen review ([review-view](../review-view/tasks.md) task 3).
  - _Requirements: 4.1, 4.2_
- [x] 7. Four progress steps while drafting, with boxes appearing early (`static/map/src/steps.ts`, test `steps`).
  - _Requirements: 2.1_
- [x] 8. Read-only map for viewers who cannot edit. The map has no controls; viewers see the same map.
  - _Requirements: 3.3_
