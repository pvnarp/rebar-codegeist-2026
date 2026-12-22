# Design: threat map

Built: the "before" state in `static/map/src/App.tsx` (the button, its line, and the viewer message), and the map, pins, top bar and progress steps below. Grey pins wait for [second-look](../second-look/design.md). Depends on [extraction](../extraction/design.md) for components and flows; the layout can start on a fixture.

## Modules

| Path | Job |
|---|---|
| `static/map/src/` new map component | Boxes, arrows, dashed boundaries, pins |
| `static/map/src/App.tsx` | Top bar with counts, **Review**, **Show dismissed**; progress steps |
| `static/map/src/styles.css` | Pin colors and boundary lines with design tokens |
| `src/api/load-draft.ts`, `src/api/types.ts` | Return components and flows with the draft |
| `package.json` | A layout library: dagre or elkjs (no WebAssembly), logged in decisions.md |

## Part chips

A part's chip counts its threats by severity in words, worst first, with the dismissed last (`chipSegments` in `static/map/src/map.ts`). Story status doesn't change it: a done story shows green on its threat card, not on the map. The older pin color rule (`threatPin`, `partPin`) is read only by tests. Threats match components by name until drafting runs per component. The byline badge uses its own severity rule ([live-pins](../live-pins/design.md)).

## Progress steps

product.md names four steps without naming them. The steps follow the pipeline in architecture.md: sentences, extract, draft, check. The step names are a design choice to confirm in review.

## Forge modules

The existing `macro` `rebar-threat-model`. Its `config` panel is *Planned* in architecture.md with no product.md screen, so it is not in this spec.

## Testing

- Unit test for the layout input built from components and flows.
- Unit test for the pin color function.
