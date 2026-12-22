# Design: live pins

Built: story status saved by issue id from Jira events and the hourly catch-up (`src/sync/stories.ts`); each review saved on its own; the live update and badge color below. The grey badge comes from the [second look](../second-look/design.md).

## Approach

1. After `saveStoryStatus` or `saveReview` changes a page's data, publish a small message on a channel for that page with `@forge/realtime` (`src/live/page-channel.ts`). The Jira trigger can't publish to a context channel, so it is a global channel, `rebar-page-<id>`, secured by a token whose claim is the page id: publish-only for the backend, subscribe-only for the macro.
2. The macro asks the `liveChannel` resolver for the channel and token (read access checked first), subscribes, and on a message calls `loadDraft`. The resolver's access checks decide what the user sees, so the message itself carries only ids and statuses, never page text. This is a design choice to confirm in the Codex review.
3. The byline color follows requirement 3 and product.md, by severity, not the map pin rule: red when a high or critical threat is open, amber when only lower threats are open, green when every accepted threat is done, grey after a page edit. `dynamicProperties` has no color field, so the color is a dot icon from the macro's resource. The badge updates on render and when the dialog closes, not live.

Facts checked on developer.atlassian.com on 2026-12-05 (working rule 7) are in docs/decisions.md: Realtime needs no manifest entry or scope; product events must use global channels; `dynamicProperties` sets title, icon and tooltip only.

## Modules

| Path | Job |
|---|---|
| `src/live/page-channel.ts` | Channel name, tokens, publish |
| `src/sync/stories.ts`, `src/api/review-threat.ts` | Publish after a change |
| `src/api/live-channel.ts` | Subscribe token after a read-access check |
| `src/index.ts` | Wiring |
| `static/map/src/App.tsx` | Subscribe and reload |
| `src/api/byline.ts`, `src/store/jira.ts`, `static/map/public/` | Color from open threats |
| `package.json` | `@forge/realtime`, logged in docs/decisions.md |
| `manifest.yml` | Unchanged: Realtime needs no entry |

## Testing

- Unit tests for the publish call on a status change and on a review, with Realtime mocked (`tests/sync.test.ts`, `tests/macro-api.test.ts`, `tests/page-channel.test.ts`).
- Unit tests for the byline color in each case (`tests/sync.test.ts`).
