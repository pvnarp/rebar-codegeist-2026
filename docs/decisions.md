# Decisions

What was decided and why, as it stands now. When a decision changes, its row changes; git keeps the history. How things work is in [architecture.md](architecture.md), and scopes are in [security.md](security.md#scopes).

## Product

| Decision | Why |
|---|---|
| Draft the threat model from the Confluence design page and follow it through Jira to the merge | SecureFlag ThreatCanvas and Palosade Security Review also exist, but both work in Jira, not on the design page |
| Name the app Rebar | The first working name was taken by a Marketplace app |
| One Forge app for Confluence and Jira, with no Bitbucket app and no audit record screen | Forge cannot combine Bitbucket with Confluence and Jira in one app. Jira's own development integration and automation already bring the merge back |
| Four Question Framework for the flow, STRIDE per element for threats, a 3 by 3 grid for severity | Widely known, easy to explain, and fits a one-click draft |
| Only people who can edit the page draft or review; anyone who can read it sees the result | Matches the page's own permissions |
| An edited threat counts as accepted. A threat a person adds is saved as accepted by them | They wrote it, so it has been reviewed |
| A redraft keeps every threat a person accepted, dismissed, edited or added, and never touches stories. **Redraft open threats** says so, with the AI runs left, before it starts | Otherwise a redraft would overwrite a person's work, and the label alone didn't say what it costs |
| **Record review** writes a "Security review" section onto the page as the user. Rebar leaves that section out of the text it reads | Recording a review must not mark the page changed or start a second look |
| License under MIT, with every runtime package listed in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) | No runtime package is under a copyleft license, and the Codegeist rules require following every license used |

## Drafting and AI

| Decision | Why |
|---|---|
| Two AI passes with forced tool calls, plus a rule pack and a validator | The Forge LLM API has no JSON mode. The rule pack gives repeatable results, and the validator ties every threat to a real sentence |
| When the rule pack is unsure whether a page states a control, it keeps the threat | A spare draft costs one dismiss; a hidden one is a gap nobody reviews |
| Claude Haiku extracts the parts; Claude Sonnet drafts the threats | Haiku costs little next to the Sonnet call |
| Run the AI pass from a queue, and show the rule pack's threats at once | A full page doesn't fit in a resolver's 25 seconds |
| One drafting call lists every part, not one call per part | One paid drafting call per pass |
| No AI retry when the model is slow, out of quota or fails. The macro says "AI pass skipped" and shows the rule pack's threats | A retry adds paid calls, and the rule pack already gives a usable draft |
| Cap AI runs per site and per page, and cache by page text and prompt version | The developer pays for every token |
| A page with more than 15 parts asks for a section instead of drawing a capped map | It covers several systems, and a capped map would leave parts out without saying so |
| Tie a threat to its part by name, not by id | Part ids are renumbered on every extraction |
| Every threat sits on a map part. A name with no single match gets its own added part | Otherwise threats are left off the map |
| Prompts treat page text as data, inside a block marked with a fresh code for each call | Resists instructions planted in the page |

## Second look

| Decision | Why |
|---|---|
| A part counts as changed when its type or its cited text changed. The page text decides, even when the redraw renames, moves or drops the part | Comparing names alone turned a one-word edit into dozens of false changes |
| Compare a redraw of up to 20 parts; a first draft still stops at 15 | A small edit to a page with 15 parts can redraw as a few more |
| The cost: a part the first draft missed isn't added by an edit elsewhere, and a new sentence saying another part was removed doesn't remove it | **Redraft open threats** covers both |
| Run the second look from the AI queue, not inside the page update trigger | One model call can pass 25 seconds, and the trigger's limit is not documented |
| Skip events the app caused in code, not with `ignoreSelf` | Forge supports that filter for Jira events only |
| No cleanup when a page is deleted | The delete event needs the broad `write:confluence-content` scope and a new consent on every site |

## Jira

| Decision | Why |
|---|---|
| Each page has its own Jira project and epic. The site setting is used only when a page has none | A design page belongs to one feature, and its editors decide where the work goes |
| Create stories one at a time and save each as Jira creates it | Bulk create can't say which threat each issue belongs to when some fail |
| When Jira refuses a story's fields, skip it and go on. Any other refusal stops the click | Create what we can, and say what failed and who can fix it |
| Accepted Low threats don't become stories by default | The lowest severity for a story is a site setting, Medium by default |
| Story links search by issue id, not key | A story moved to another project is still found |
| A deleted story frees its threat for a new one; the hourly catch-up never does | A delete event is certain. A story the search can't find may only be one the app can't see |
| Show the threat in a `jira:issueContext` panel, only on issues with the `rebar` property | Everyone who views the story sees it, and no other issue does |
| The story says who accepted the threat through a Jira mention | Reading a display name needs another scope |
| Only a Jira admin can save site settings, checked in the resolver | Every module shares the resolver, so any of them could call the save |

## Rovo and Teamwork Graph

| Decision | Why |
|---|---|
| Rovo actions take the page from the user's Confluence context before any page id the agent passes | The model can get ids wrong; the context can't |
| The agent and the MCP tools can never accept a threat, and `draft-threats` is not an MCP tool | Accepting is a person's job, and drafting writes data and can start a paid AI pass |
| Teamwork Graph shows only the page's owners and editors, read as the viewer | The page to Jira link errors on Atlassian's side in the Preview |
| Send Teamwork Graph a registered query's key, kept in a Forge variable | New apps cannot send raw Cypher |

## Interface

| Decision | Why |
|---|---|
| Plain CSS on Atlassian design tokens. No Atlassian Design System components and no CSS-in-JS | Two components nearly doubled the welcome screen's JavaScript, and their styling likely needs `unsafe-inline` in the content security policy |
| One accent color, safety orange, from Atlassian's own tokens | Gives Rebar its own look and keeps light and dark mode right |
| The macro is a summary card; the full review opens in a full-screen modal | The modal reuses the macro's own resource, so the manifest doesn't change |
| The byline shows its state as a colored dot, and updates on the next render | The byline has no color field, and a live badge needs another write scope |
| The sample page has no macro in it; **Threat model** under the title opens the same view | Inserting a macro needs an extension key that depends on the environment |
| The welcome starts on your personal space and the project last used for Rebar stories | A new site reaches its first threat model faster |

## Platform and data

| Decision | Why |
|---|---|
| Store data in Forge SQL, one saved model per page | Relational data and counts, shared by the Confluence and Jira sides |
| Apply the schema on install and upgrade, and again only when a table is missing | Forge limits schema changes to 25 a minute per install, so they stay off the page load |
| Live updates use one Realtime channel per page, with a token that carries the page id. Messages hold ids and statuses only | Jira events can publish only to a global channel, and without the token anyone on the site could listen |
| The macro reloads through the normal load after a live update | The access checks still apply |
| Leave `app.rovo` out of `manifest.yml` for now | Forge CLI 15.0.0 fails lint with it. [setup.md](setup.md#rovo-mcp-server) has the block to add before Jan 5, 2027 |

## Development

| Decision | Why |
|---|---|
| Work directly on the Mac, with no dev container | Speed |
| `scripts/with-forge.sh` asks for the Forge email and token at prompts | The token stays off disk and leaves with the shell |
| Agents deploy only to the development environment, inside a shell the owner started | That token reaches only Forge |
| Specs live in `.kiro/specs/`, one folder per area. [product.md](product.md) wins on any conflict | Agents need one list per area to check work against |

## Packages

Exact versions, pinned in `package.json`.

| Package | Version | Why |
|---|---|---|
| `@forge/llm` | 1.0.9 | The AI passes. Newer releases needed a newer `@forge/api` |
| `@forge/events` | 3.0.9 | The queue for the AI passes. Pinned with `@forge/llm` |
| `@forge/realtime` | 1.0.3 | Updates on an open page |
| `@forge/bridge` | 7.5.1 | Custom UI. This version clears the `css-what` advisories |
| `@dagrejs/dagre` | 3.1.4 | Lays out the map. Plain JavaScript, because Custom UI can't run WebAssembly, and smaller than elkjs |
| `typescript` | 6.0.3 | `typescript-eslint` did not support 7 |
| `eslint`, `typescript-eslint` | 10.16.0, 8.75.0 | Dev only. Both drop a vulnerable `minimatch` |
| `vite` | 8.4.4 | Dev only. Fixes a critical dev server advisory (GHSA-p4f5-76q4-ffq7) |
| `playwright` | 1.65.2 | Dev only. Takes screenshots of the built screens without a deploy |
| `jsdom` | 31.1.0 | Dev only. Tests that need keyboard focus in a DOM |
| `prosemirror-view` (override) | 1.42.6 | `@forge/bridge` asks for a version with a paste XSS advisory |
| `glob` under `@forge/manifest` (override) | 14.0.9 | `@forge/manifest` asked for a version with a known advisory |
| `cross-spawn` (lockfile) | 7.1.2 | Dev only. Fixes command injection advisories on Windows |
