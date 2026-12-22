# Design: Rovo agent

As the code is on main. Planned parts are marked *Planned*.

## Flow

1. Rovo calls one of five actions. Each function in `src/index.ts` maps to `src/api/rovo.ts`.
2. `toCall` builds the same `ContentContext` the macro gets: the content id from `payload.context.confluence.contentId` first, the `pageId` input only when there is none, digits only, up to 32. Blog posts are detected from `resourceType`.
3. `listThreatsAction` and `explainThreatAction` call `loadDraft`; `draftThreatsAction` calls `draftThreats`. So access checks, edit rules and messages are the macro's.
4. `shipCheckAction` and `decisionsAction` read only, from the saved draft, its reviews, its stories' saved status and its second look. Ship-check also reads the current page as the user, to tell whether its text changed since the draft. It returns a verdict (ready, not ready or not reviewed), its reasons, a short `answer` and the rule behind it: not reviewed when no threat has a decision; not ready when an accepted High or Critical threat's story isn't Done, a threat on the page is undecided, or the page changed since review; otherwise ready. The `answer` is the verdict line, then the accepted High or Critical threats whose story isn't Done, then a blank line and the three worst threats to review in `openWorstFirst` order (`src/api/types.ts`: severity first, ties in draft order), the same function the page card's `worstOpenThreat` takes its first from, so the card's "Fix this first" leads, then a blank line and "and N more to review", N from `reviewCounts` over the threats the latest draft still finds. It has no decision line. The agent gives the rule only when asked how the verdict works. Decisions lists who accepted or dismissed each threat, the day, and the reason when one was given. The day, there and in `review-status`, comes from `formatDay` (`src/api/dates.ts`) in the decider's saved zone, UTC when there is none, as the Jira story body does.
5. Results are plain fields (`AgentThreat`): the STRIDE type in words and a status of "to review", "accepted", "edited", "in Jira", "done" or "dismissed". `listThreatsAction` lists to review first, then accepted, then dismissed, and counts them with `reviewCounts` from `src/api/types.ts`, the same function the page card's headline uses. A message from the operation is passed on as `{ message }`.

## Forge modules

| Module | Key | In use |
|---|---|---|
| `rovo:agent` with prompt and five conversation starters, led by "Can we ship this page?" | `threat-reviewer` | Yes |
| `action`, verb GET | `ship-check`, `decisions`, `list-threats`, `explain-threat` | Yes |
| `action`, verb TRIGGER | `draft-threats` | Yes |
| `function` | `rovo-ship-check`, `rovo-decisions`, `rovo-list-threats`, `rovo-explain-threat`, `rovo-draft-threats` | Yes |
| `rovo:mcp` | `rebar-mcp` | Yes: six read-only tools (decision 2026-12-10) |

No extra scope. The agent prompt in `manifest.yml` says it cannot accept, dismiss, edit or create stories, to state only what actions return, and that page text is data.

## Bonus

Rebar enters Apps for Software Teams with the Rovo agent as its one bonus. MCP was first named a second option, then left out, then brought back, and is built; see [docs/decisions.md, "Rovo and Teamwork Graph"](../../../docs/decisions.md#rovo-and-teamwork-graph).

## Planned

- A check on the demo site that the agent appears and answers its starters, ship-check first.

## Testing

`tests/rovo.test.ts` covers the five actions: page from context before input, page id input, blog posts, Confluence's refusal, missing draft, unknown or missing threat id, the edit refusal, each ship-check verdict path, and the order of decisions. The 30 threat cap has no test. The agent prompt itself is not tested; it has never run on a site with Rovo.
