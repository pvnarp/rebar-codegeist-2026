# Tasks: review view

> This tasks.md is the source of truth for what is built in this area. The order of work across areas is in [../README.md](../README.md). On any conflict, [docs/product.md](../../../docs/product.md) wins.

Tasks 4 and 5 merged in PR #19; task 6 came with the threat map; tasks 3, 7, 8 and 9 came together.

- [x] 1. Accept, dismiss with a reason and reopen from each card (built in the macro; see [core-draft](../core-draft/tasks.md) task 8).
  - _Requirements: 3.1, 3.2_
- [x] 2. The create button shows how many stories it will create (`static/map/src/StoriesPanel.tsx`).
  - _Requirements: 6.1_
- [x] 3. Open a full-screen review with the page text and the cards side by side (`App.tsx` review mode in a `fullscreen` Modal, `main.tsx`). Page id in the modal not yet checked on a site.
  - _Requirements: 1.1, 3.4_
- [x] 4. **Show in page text** on a card highlights its source sentences in the page text beside the cards (`static/map/src/PageText.tsx`, `source.ts`, test `source`).
  - _Requirements: 2.1_
- [x] 5. Rebar's own design page in `samples/rebar.adf.json`, drawn from docs/security.md.
  - _Requirements: 7.1_
- [ ] 5a. A live AI pass on the Rebar sample reaches the threats in docs/security.md (3 of the 8 keyed AI threats found on 2026-12-19, see [results](../../../docs/evidence/results.md#rebars-own-design)).
  - _Requirements: 7.2_
- [x] 6. Selecting a card highlights its part on the map, after [threat-map](../threat-map/tasks.md). Matched by part name for now.
  - _Requirements: 1.1, 2.2_
- [x] 7. Edit a card: save the new text as edited, with before and after in the event (`src/api/edit-threat.ts`, `saveEdit`, `ThreatForm.tsx`, test `edit-threat`).
  - _Requirements: 3.3_
- [x] 8. **Add a threat** with origin person and a required source sentence (`addThreat`, `saveAddedThreat`, test `edit-threat`).
  - _Requirements: 5.1, 5.2_
- [x] 9. Assumptions strip, after [extraction](../extraction/tasks.md) (`Assumptions` in `App.tsx`, from the system model).
  - _Requirements: 4.1_
- [x] 10. Quiet header and toolbar: severity bar, **Show** menu, **More** menu, subtle **Close** and the **Keys** popover; the pills, key hint and legend line are gone (`Review.tsx`, `ReviewControls.tsx`, `styles.css`, test `review-header`). Quiet page PR 1.
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_
- [x] 11. One page column: no margin notes, page text 680 px at most, one gutter tag per sentence (a numbered pin until task 31) with a neutral **+N** badge that opens the sentence's list as a popover, 1 px neutral underlines with the picked sentence in its severity, no edge strip (its labels now on the tags), and the "no sentence left on the page" line (`PageView.tsx`, `Review.tsx`, `styles.css`, tests `page-view-one-column`, `page-view-count-list`, `review-narrow-layout`). Quiet page PR 2.
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_
- [x] 12. Decision first in the detail panel: a sticky bar with **Accept**, **Dismiss** (asks for a reason in the bar) and "11 of 17" with previous and next; no footer; tags, title, one line for the part, boundary, likelihood and impact instead of the meters; quote, Why it matters, Fix; three collapsed rows (How it goes wrong, Done when, Page owners from Teamwork Graph) whose open state the review keeps; **Edit this threat** last (`ThreatDetail.tsx`, `GraphContext.tsx`, `Review.tsx`, `review-model.ts`, `styles.css`, tests `detail-decision-first`, `review-detail`, `review-model`). Quiet page PR 3.
  - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_
- [x] 13. A readable map band: fit to the band's width in a 250 px band, part names never under 11 px with sideways scroll past that, pins on other parts faded to 35 percent while a threat is open (gone since task 19), zoom in, out and **Fit** grouped small at the bottom right, and Map only unchanged (`ThreatMap.tsx`, `map.ts`, `Review.tsx`, `styles.css`, test `map-band`). Quiet page PR 4.
  - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5_
- [x] 14. The 500 px layout: below 760 px a two-line header (logo, title, **Close**; severity bar, progress, **Create N stories**), **More** beside the three mode tabs, a 150 px map band, the page flowing, and the open threat as a card under its sentence with **Fix and details** opening the rest in place; no panel below the page; 1440 unchanged (`Review.tsx`, `PageView.tsx`, `ThreatDetail.tsx`, `styles.css`, tests `review-narrow-card`, `review-narrow-layout`). Quiet page PR 5.
  - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_
- [x] 15. **Show in page** on the 500 px card beside **Fix and details**, one tap with the details closed, and not repeated inside them; the 1440 panel unchanged (`ThreatDetail.tsx`, `styles.css`, test `review-narrow-card`).
  - _Requirements: 12.7_
- [x] 16. "No threats match" hidden under the open **Add a threat** form at 500 px, as the wide panel already does; still shown with the form closed (`Review.tsx`, test `review-narrow-card`).
  - _Requirements: 12.8_
- [x] 17. Band focus view: with a threat picked, the band draws only its part, the parts one flow away, their flows and boundaries, laid out alone and fitted with 24 px padding; names never under 11 px, boundary labels dropped first, then flow labels shortened; nothing picked and Map only unchanged (`map.ts`, `ThreatMap.tsx`, test `map-focus`). Band PR 1.

- [x] 18. Band with nothing picked: the whole map fitted both ways, or, when names would go under 11 px, a summary with one box per trust boundary (parts and threats) and **Open full map** at the top right, which switches to Map only; focus view and Map only unchanged (`map.ts`, `ThreatMap.tsx`, `Review.tsx`, `styles.css`, tests `map-band`, `map-focus`). Band PR 2.
  - _Requirements: 11.6, 11.7_

- [x] 19. Band pins (severity chips since task 32): only the picked threat's pin on the band, a neutral **+N** badge (named "N other threats on <part>") on parts with other threats, no pins and **+N** per part with threats when nothing is picked, the fade-to-35-percent rule and its tests removed; Map only, focus view and summary unchanged (`ThreatMap.tsx`, `styles.css`, test `map-band`). Band PR 3.
  - _Requirements: 11.3, 11.5_

- [x] 20. Band controls: zoom in, zoom out, **Fit** and drag to pan removed from the band; one **Open full map** link (`BandHead`, which replaces `SummaryHead`) at the top right, in a row above the frame, in every band state, with the summary's note kept on the summary only; Map only keeps its zoom group and drag (`ThreatMap.tsx`, `styles.css`, test `map-band`). Band PR 4.
  - _Requirements: 11.2, 11.4, 11.5_

- [x] 21. Band fade: on the band the drawing sits in a `band-fade` group keyed on the picked threat, so a new pick remounts it and it fades in over 150 ms (opacity only, no fill mode); `prefers-reduced-motion: reduce` sets no animation; Map only has no group and no fade (`ThreatMap.tsx`, `styles.css`, test `map-band-fade`). Band PR 5.
  - _Requirements: 11.9, 11.5_

- [x] 22. Band under 600 px wide: no drawing; with a threat picked a flow strip (upstream parts, the picked part in bold, downstream parts, joined by arrows, wrapping), with nothing picked the boundary summary as text lines (name, parts, threats); **Open full map** kept; 600 px and up and Map only unchanged (`map.ts`, `ThreatMap.tsx`, `styles.css`, test `map-band-strip`). Band follow-up 1.
  - _Requirements: 11.10, 11.4, 11.5_

- [x] 23. Band counts follow the **Show** filter: "+N" counts only the part's shown threats (`pinned`, the review's `shown`) and hides at 0; the summary boxes and the text summary count only shown threats; Map only unchanged (`ThreatMap.tsx`, test `map-band`). Band follow-up 2.
  - _Requirements: 11.3, 11.8, 11.10_

- [x] 24. Band "+N" as a keyboard stop: a `role="button"` badge in the drawing's tab order, named "N more threats on <part>", whose Enter, Space or click picks the part's next shown threat in review order (wrapping; the first when the picked threat is elsewhere), with a `--ds-border-focused` focus ring and focus kept on the badge after the pick; Map only unchanged (`ThreatMap.tsx`, `styles.css`, tests `map-band-keyboard`, `map-band`). Band follow-up 3.
  - _Requirements: 11.11, 11.3_

- [x] 25. Band keeps keyboard focus across a redraw: one `focusKey` and `focusTarget` pair in `ThreatMap` notes the band control with focus before a pick and focuses it, or the picked part's chip (its pin until task 32), after the remount; never moves focus from outside the band; replaces follow-up 3's `refocus` (`ThreatMap.tsx`, test `map-band-focus`, `jsdom` added). Band follow-up 4.
  - _Requirements: 11.12, 11.11_

- [x] 26. Band caps small maps at normal size: `bandMaxScale(parts, otherwise)` returns `SMALL_MAP_MAX_SCALE` (1) for `SMALL_MAP_PARTS` (2) parts or fewer; `fitBand` (given the layout's `boxes`) and `fitFocus` (from the focus model's parts) cap their scale with it, centered as before; three parts or more unchanged; Map only unchanged (`map.ts`, test `map-band-small`). Band follow-up 5.
  - _Requirements: 11.13, 11.1, 11.2_

- [x] 27. Band caps every map at normal size: `BAND_MAX_SCALE` (1) caps `fitBand` and `fitFocus` for any number of parts, replacing `bandMaxScale`, `SMALL_MAP_PARTS`, `SMALL_MAP_MAX_SCALE` and the focus view's 1.5 cap; centred, 11 px name floor and summary as before; Map only unchanged (`map.ts`, tests `map-band-small`, `map-band`). Small 1.
  - _Requirements: 11.13, 11.1, 11.2_

- [x] 28. Flow strip names as buttons: under 600 px each strip name whose part has a shown threat is a `flow-strip-part` button (`data-part`) that picks the part's first shown threat (`pinsOf`, review order, Show filter); the picked part's is `flow-strip-picked` and `aria-current`; a part with no shown threat stays text (the picked one `<strong>`). `focusKey` names it `strip:<part>`, `focusTarget` finds it again, and `ThreatMap` holds the measured frame so a remounted band starts as the strip. Tests in `map-band-strip-buttons`.
  - _Requirements: 11.14, 11.10, 11.12_

- [x] 29. Band never crops: `fitFocus` fits the whole focus set (part, one-flow neighbours, their boundary boxes, chips and "+N") with `FOCUS_PAD` 16 px at scale 1 at most, the SVG at the frame's size; when names would go under 11 px it sets `strip` and the band shows the flow strip at any width. `FOCUS_STEPS`, the band's scroll and scroll-into-view removed; `.map-scroll` on the band `overflow: hidden`; Map only unchanged (`map.ts`, `ThreatMap.tsx`, `styles.css`, Event pipeline fixture `scripts/screenshots/event-pipeline.ts`, new test `map-band-no-crop`, tests `map-focus`, `map-band-small`, `map-band`, `map-band-keyboard` rewritten to the rule). Band PR A.
  - _Requirements: 11.2, 11.6, 11.7, 11.10, 11.14_

- [x] 30. Flow labels never overlap: `shownLabels(layout)` in `map.ts` shows a label only when its box (`labelBounds`, 1 unit clear) misses every part box with `CORNER_REACH` above and right ("+N", chips' corner), every boundary label, every flow line (its own too) and every label already shown, in flow order. `Drawing`'s `Arrow` gives every flow `role="group"` and the name "Flow: <from> to <to>: <data>"; a hidden one gets `label-hidden` (opacity 0, still read), a 10 unit `flow-hit` stroke, `tabIndex` 0, a `--ds-border-focused` focus ring, and on hover or focus `ThreatMap`'s `tip` draws its label last as `flow-tip`. `MapArrow` gains `from` and `to`. Shared drawing, so Map only and the stories map get the rule too (`map.ts`, `ThreatMap.tsx`, `styles.css`, new test `map-edge-labels`). Band PR B.
  - _Requirements: 11.15, 11.5_

- [x] 31. Gutter severity tags: each sentence's numbered pin becomes a `SeverityTag` (CRITICAL, HIGH, MEDIUM or LOW in its token colors, bold for critical), ringed 2 px in `--ds-border-focused` on the picked sentence; hovering or focusing the tag or **+N** shows the sentence's list (lozenge and title rows, no number) with focus kept, hidden on Esc, blur or mouse leave; a click on **+N** still pins it; new labels "High threat: <title>, 1 more on this sentence" and "2 threats on this sentence, show list"; gutter 96 px (72 px below 760 px) with **+N** wrapping; `PageView` drops `numberOf`; map pins and the panel unchanged (`PageView.tsx`, `Review.tsx`, `styles.css`, new test `gutter-severity-tags`, tests `page-view-one-column`, `page-view-count-list`, `review-narrow-card`). Severity tags PR 1.
  - _Requirements: 9.2, 9.3, 9.7, 9.8, 9.9_

- [x] 32. Map part chips: in Map only every part with shown threats, and on the band only the picked part, shows one `PartChip` on its top right edge counting its shown threats by severity in words, worst first ("1 crit · 1 high"), then a neutral "N dismissed", each segment in its `--ds-` token color, ringed 2 px in `--ds-border-focused` on the picked part, in place of numbered `MapPin`s and Map only's overflow "+N"; the picked part on the band drops its "+N". One keyboard stop named "<part>: N threats, ..." that picks `nextOnPart`; hover or focus lists the part's threats worst first by severity word and title (`ChipList`), Esc hides it and keeps focus. `drawnBounds`, `fitFocus` and `shownLabels` take chip widths, so the band's fit and the flow labels keep clear of chips; `focusKey`/`focusTarget` use "chip:<part>" and `.part-chip.picked` (`map.ts`, `ThreatMap.tsx`, `styles.css`, tests `map-part-chips`, `map-band`, `map-band-keyboard`, `map-band-focus`, `map-band-no-crop`, `map-edge-labels`, screenshots `sevchip-*`)
  - _Requirements: 11.3, 11.5, 11.6, 11.11, 11.12, 11.15, 11.16, 11.17_

- [x] 33. Panel severity words: the panel header drops its numbered pin and starts with the severity lozenge; "Also on <part>" rows start with `SeverityTag` and are named "<Severity> threat: <title>", in the panel and the card; the gutter list is named "Threats on this sentence"; `PinGlyph`, `pin-glyph`, `numberOf` (in `Review` and `ThreatMap`) and `OtherPin.number` removed; "7 of 17" kept (`ThreatDetail.tsx`, `Review.tsx`, `ThreatMap.tsx`, `PageView.tsx`, `review-model.ts`, `styles.css`, new test `panel-severity-words`, prop removals in the tests named in design.md). Severity tags PR 3.
  - _Requirements: 13.1, 13.2, 13.3, 13.4, 10.3, 12.5_

- [x] 34. Chip list placement and focus: `chipListAt(box, width, size, view)` in `map.ts` puts a chip's list above the chip and its ring when it fits in the SVG's view box, else under the part's box, else on the side with more room, right-aligned to the chip and its left edge in the view, so it never covers the part's box or name. `PanZoom` passes its view box to its children, and `Drawing` passes it to `ChipList` (whole layout when not given). `ThreatMap`'s `peek` state holds the hovered chip, the keyboard-focused chip (`:focus-visible` on focus, so a click's focus does not count) and whether Esc hid the list; the list shows for the hovered chip, else the focused one, so the mouse leaving a focused chip keeps it open (`ThreatMap.tsx`, `map.ts`, new test `map-chip-list`, screenshots `sevlist-*`; the shooter's `keys.keyboard` presses Shift before focusing). Severity follow-up 1.
  - _Requirements: 11.17_

- [x] 35. Gutter list Esc and row focus: on a gutter tag's list shown by hover or focus (not pinned), Esc hides it and keeps focus on the tag (from a row, focus moves to the tag; on **+N** it stays), and a row click picks its threat, hides the list and puts focus on the tag, so focus never falls to the page. The group's `onKeyDown` and the row's click call `hide` in `PageView`; a pinned list keeps the review's Esc and row focus on **+N**. The source-text Esc test becomes a rendered `Review` test (`PageView.tsx`, test `gutter-severity-tags`, screenshots `sevesc-*`). Severity follow-up 2.
  - _Requirements: 9.7_

- [x] 36. "11 of 17" opens the threat list: the panel's and card's position is a button (`aria-haspopup="listbox"`, `aria-expanded`, named "Threat 11 of 17, open the list") opening every shown threat in review order with its severity tag and title, the current one selected; arrows, Home and End move, Enter, Space or a click picks, scrolls the page row into view (the page's scroll box at full width, the row to the top below 760 px) and focuses the button; Esc closes only the list; j, k, a and d wait while it is open (`ThreatDetail.tsx`, `Review.tsx`, `keys.ts`, `styles.css`, new test `review-order-list`, screenshots `order-*`). Review view item 1.
  - _Requirements: 10.6, 10.1, 12.4_

- [x] 37. Picked threat's tag beside every quoted sentence: `PageView` walks each row's sentences, rings a sentence's own tag when the picked threat quotes it, and adds the picked threat's `SeverityTag` (ringed, not a button) beside a quoted sentence with no tag; test `page-view-quote-tags`; screenshots `quotetag-*` (synthetic second quote on threat 7).
  - _Requirements: 9.8_

- [x] 38. Keys popover lists the jump list keys: `KeysHelp` keeps its lines, then a `keys-help-head` heading (Jump list: the "N of M" button) and a second `keys-help` list: Enter or Space opens, arrows move, Enter picks, Esc closes, for editors and viewers (`ReviewControls.tsx`, `styles.css`, test `review-header`, screenshots `keysjump-*`). Keys follow-up.
  - _Requirements: 8.6, 8.4, 10.6_

- [x] 39. Jump list stays open on a press inside it: the list's `onMouseDown` keeps focus on its row for a press that is not on a row (`preventDefault`), and the wrap's blur closes it only when focus moves to an element outside `.order-wrap` (Tab), not when it drops to nowhere; Esc, a pick, a press outside and a second press of the button still close it (`ThreatDetail.tsx`, test `review-order-list`, screenshots `jumpclick-*`, a real Chromium mouse press on the list's scrollbar). Jump list follow-up 2.
  - _Requirements: 10.7, 10.6_

- [x] 40. Tags worst severity first within a row (new; before it, and before task 37 too, a row showed its tags in sentence order): `PageView` sorts the row's sentence-order tag list by `WORST_FIRST` with a stable sort (a group by its worst threat, the extra quote tag by the picked threat), so ties stay in sentence order; nothing else from task 37 changes. Test `page-view-tag-order`; screenshots `tagorder-*`. Tag order follow-up 3.
  - _Requirements: 9.2, 9.8_

- [x] 41. Picked threat's own tag first, ringed: a sentence holding the picked threat (its own or a quote) shows the picked threat's tag, ringed, with +N for the rest; no tag of another severity is ringed; the +N list stays worst first; the borrowed tag on a quoted sentence with no tag, worst first for sentences without the pick, and clearing the pick are unchanged (`PageView.tsx`; new test `page-view-picked-own-tag`; changed test `page-view-quote-tags` "a quoted sentence with another threat's tag"; screenshots `owntag-*`). Own tag follow-up.
  - _Requirements: 9.8, 9.2, 9.3, 9.7_

- [x] 42. Fixed tag column, left-aligned titles: the jump list rows, a sentence's **+N** list rows and the panel's "Also on <part>" rows lay out as a grid, the severity tag in a 64 px column, then the title left aligned, the tag beside a wrapped title's first line; "Also on" rows stack under their line; markup, keys and focus unchanged (`styles.css`, new test `review-list-tag-column`, screenshots `tagcol-*`). Tag column.
  - _Requirements: 10.8, 10.6, 9.7_

- [x] 43. Card legend counts threats to review: the page card's legend counts only threats with no decision, so it adds up to the headline; "Reviewed so far: N of M" stays the only total; legend named "Threats to review by severity" (`SummaryCard.tsx`, new case in test `summary-card`, screenshots `cardlegend-*` with two made-up decisions on the Event pipeline sample). Card legend.
  - _Requirements: 14.1, 14.2, 14.3_

- [x] 44. Map labels whole, strip parts once: flow labels never cut (no "…"), shown whole when clear or on hover and focus otherwise, on the band and in Map only; the flow strip lists each part once, a two-way part on the left with "↔" named "feeds and reads" (`map.ts`, `ThreatMap.tsx`, `styles.css`, `EP_MODEL_TWO_WAY` in `scripts/screenshots/event-pipeline.ts`, new test `map-labels-strip-once`, tests `map-band-strip` and `map-focus` changed to the new rule, screenshots `maplabel-*` and `twoway-strip-*`). Map labels PR.
  - _Requirements: 11.18, 11.19, 11.7, 11.10, 11.15_

- [x] 45. Flow labels wrap: a flow label is never wider than the widest part box (200 units); a longer one wraps at spaces onto more lines, drawn and hovered, so it never widens the map; never cut (`labelLines`, `labelTop`, `LABEL_MAX_W`, `LABEL_LINE` in `map.ts`, `LabelLines` in `ThreatMap.tsx`, `LONG_LABEL` and `EP_MODEL_LONG_LABEL` in `scripts/screenshots/event-pipeline.ts`, new test `map-long-label`, screenshots `longlabel-*`). Label wrap PR.
  - _Requirements: 11.20, 11.18, 11.15, 11.7_

- [x] 46. Card Review button opens on the threat to fix first; footer says "N AI drafts failed Rebar's checks" (singular for one); stored note, `pageOrder` and stepping unchanged (`SummaryCard.tsx`, `scorecard.ts`, new test `summary-card-open-review` on the SSO sample, tests `scorecard` and `summary-card` changed for the new footer words).
  - _Requirements: 15.1, 15.2, 15.3_
