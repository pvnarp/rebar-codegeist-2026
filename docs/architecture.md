# Architecture

How Rebar works inside. The user's side is in [product.md](product.md); the app's own security is in [security.md](security.md).

## Overview

One Forge app for Confluence (required) and Jira (optional), installed from one link. The two products share one installation and one database. All code and AI calls run on Atlassian's infrastructure; there are no external servers or API keys.

```
Confluence page ─▶ extract ─▶ system model ─▶ draft ─▶ draft threats ─▶ review (person)
      ▲            (LLM +       (parts, flows,  (LLM + rule                    │
      │           validator)     boundaries)   pack + validator)               ▼
      │                                                                  Jira stories
 status, byline ◀── sync ◀── story status ◀── Jira automation ◀── PR merged   │
      │                                                                        │
 page edited ─▶ drift: re-extract, diff against the reviewed model, grey parts │
                                                                               ▼
                                                    issue panel, Rovo agent, MCP tools
```

## Method

Rebar follows Shostack's Four Question Framework, and each question has a place in the app:

| Question | In Rebar |
|---|---|
| What are we working on? | The system map drawn from the page |
| What can go wrong? | STRIDE threats on each part |
| What are we going to do about it? | Accepted threats at or above Medium (a setting) become Jira stories |
| Did we do a good job? | Live status, and the second look after edits |

Threats come from STRIDE per element. Only the letters that apply to each element type are asked:

| Element | S | T | R | I | D | E |
|---|---|---|---|---|---|---|
| External entity | ✓ | | ✓ | | | |
| Process | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Data store | | ✓ | ✓¹ | ✓ | ✓ | |
| Data flow | | ✓ | | ✓ | ✓ | |

¹ Only when the store is an audit log.

Severity comes from a 3 by 3 grid. The AI proposes likelihood and impact with a one-line reason each, and the app computes the result:

| | Impact low | Impact medium | Impact high |
|---|---|---|---|
| Likelihood high | Medium | High | Critical |
| Likelihood medium | Low | Medium | High |
| Likelihood low | Low | Low | Medium |

Not used: PASTA (a multi-week process), LINDDUN (privacy; a later option), attack trees (slow to build), DREAD (inconsistent between reviewers), CVSS (made for known vulnerabilities, not design threats). OWASP Top 10 is used only as a label where a threat clearly matches.

## Forge modules

| Need | Module or API |
|---|---|
| Page menu action | `confluence:contentAction` |
| Summary card, threat map and review | `macro` with Custom UI |
| Threat and story count badge | `confluence:contentBylineItem` with `dynamicProperties` computed from the store; clicking it opens the threat model in a dialog |
| Welcome and settings | `confluence:globalPage` (welcome) and `jira:adminPage` with `useAsConfig` (settings), on the `welcome` resource |
| Page edits | `avi:confluence:updated:page` trigger; the page is read through REST v2 |
| Story context | `jira:issueContext`, shown only on issues with the `rebar` issue property, which each story gets when it is created |
| Story status | `avi:jira:updated:issue` and `avi:jira:deleted:issue` triggers, plus an hourly `scheduledTrigger` catch-up |
| AI | `llm` module with `@forge/llm` |
| Long jobs | `@forge/events` queue and consumer |
| Live updates | `@forge/realtime` |
| Jira as an optional app | `app.compatibility` with Confluence required and Jira optional; stories are created as the user through `requestJira` |
| Storage | Forge SQL, with the schema applied on install and upgrade, and again only if a table turns out to be missing |
| Rovo | `rovo:agent` with `action` modules |
| MCP | `rovo:mcp` (Preview): six read-only tools |
| Page owners and editors | Teamwork Graph (Preview), read as the viewer through one registered query |

## Code layout

```
manifest.yml
src/
  index.ts    resolver entry point
  api/        operations shared by UI resolvers, Rovo actions and MCP tools
  page/       reads a page and turns it into numbered sentences
  draft/      the rule pack, severity grid, and the AI pass with its queue job
  jira/       creates Jira stories as the user, and builds their text
  extract/    AI pass 1: page text to system model
  validate/   checks on AI output
  drift/      compares two system models, and drafts the changed parts
  sync/       Jira story status to cards and badge
  store/      Forge SQL schema, drafts and reviews
  triggers/   Confluence page events, and the second look they queue
  graph/      the page's owners and editors from Teamwork Graph
  live/       Realtime messages to open macros
static/
  map/        threat map and review view
  welcome/    welcome and settings
prompts/      versioned prompts
samples/      made-up design pages
scripts/      with-forge.sh, for Forge credentials
tests/
```

Every surface calls the same `api` layer, so the agent and MCP tools can do nothing the screens can't.

## Generation

The rule pack runs in the resolver, so its threats appear at once. The AI passes run from a queue consumer with a 300 second limit, because a full page doesn't fit in a resolver's 25 seconds, and the macro checks back every five seconds until they are done.

Extraction runs first and saves the system model for the map. Drafting then works per part, in one call. If extraction fails, drafting works straight from the sentences, so a failed extraction never fails the draft. No AI threat repeats a rule-pack threat (same STRIDE letter on a sentence the rule pack cites).

1. **Sentences.** Read the page as the user, convert it to plain text, split it into sentences with stable ids (`s12`), and hash the text. The same text and prompt version never pay for the AI twice.
2. **Extract (AI pass 1).** Return the system model: components (with element type and trust zone), flows (with whether they cross a boundary), assets, and assumptions. Every item cites sentence ids. Anything the page doesn't state goes into assumptions.
3. **Validate.** Drop items with missing or unknown citations, drop flows to unknown components, merge duplicates. Over 15 components means the page covers several systems: the model is saved with no parts and a note, and an editor picks a section by its heading. Rebar reads the page again as them, and models only that section's sentences when the text still matches the draft. Whether a flow crosses a boundary is computed from its ends' boundaries, never taken from the model.
4. **Draft (AI pass 2 and rule pack).** For each component, ask only the allowed STRIDE letters, using only its cited sentences. Each threat has a title, a short attack story, likelihood and impact with reasons, citations, a mitigation, and acceptance criteria. The rule pack adds known patterns (an inbound webhook can be spoofed, an admin screen needs an audit record, a public endpoint needs a rate limit) so the important threats appear every time.
5. **Validate.** Citations must exist, and the threat's title, fix and attack story must share at least two key words with the cited sentences (the part's name doesn't count). The STRIDE letter must fit the element type. Duplicates merge. At most four threats per component, highest severity first. Severity is computed from the grid. A schema failure gets one retry with the error, then partial results with a note.

Example threat:

```json
{
  "componentId": "c1",
  "stride": "T",
  "title": "Refund amount can exceed the original charge",
  "attackStory": ["Buy a $5 item", "Request a $500 refund", "Service refunds without checking the charge"],
  "likelihood": { "level": "medium", "why": "Needs a real order, nothing more" },
  "impact": { "level": "high", "why": "Direct money loss" },
  "source": ["s7"],
  "mitigation": "Check refunds against the original charge and earlier refunds",
  "acceptanceCriteria": ["A $500 refund on a $5 order is rejected with 422", "Every refund is logged with its actor"]
}
```

### Prompts and models

- One versioned prompt per pass in `prompts/`, so a prompt change is a reviewed change.
- Each prompt holds the STRIDE definitions, the element table, the schema, one worked example, and the citation and assumption rules. Page text goes in a marked data block that the prompt treats as data only.
- The Forge LLM API has no JSON mode. Each pass defines one tool whose parameters are the schema and forces it with `tool_choice`.
- Haiku for extraction, Sonnet for drafting (`claude-sonnet-5`). Sonnet 5 and Opus 5 take no temperature, so repeatability comes from the rule pack, the validator and the cache.
- The developer pays for every token. Every AI run, the drafting pass and the second look alike, takes a run in one conditional update per limit: at most 20 runs a day per installation, 5 a day per page, and one per page every 2 minutes. A second look for an edit inside that window is skipped; the next edit gets one.

## Data model

Stored in Forge SQL, because threats, parts and stories are relational and counts are single queries. There is one model per page, keyed by page id.

| Table | What it holds |
|---|---|
| `model`, `sentence`, `threat` | The draft, its numbered sentences, and its threats with their reviews |
| `event` | Every review action, append-only |
| `jira_target` | The project, epic and story type a page's stories go to |
| `story`, `story_status` | The issue created for each threat, and its latest status by issue id |
| `ai_job` | The latest AI pass per page, keyed by text hash and prompt version |
| `ai_usage`, `ai_page_usage` | AI runs per day, for the site and for each page |
| `system_model`, `model_component`, `model_flow` | The map: status, boundaries and assumptions, then parts and flows |
| `drift` | What the second look found after an edit |
| `open_request` | A threat a Jira story asked the macro to open, taken once within 10 minutes |
| `settings` | One row of site settings |

A new draft keeps the review of every threat it finds again, drops unreviewed threats it no longer finds, and keeps reviewed ones marked as no longer current. Each threat keeps the text of its source sentences, so a dropped one still quotes what caused it.

## Status sync

- A status change on a linked story updates the threat and is published over Realtime, so an open page updates without a reload. A scheduled job catches missed events.
- The issue triggers save the status of any issue that is a Rebar story, and the hourly job re-reads up to 100 unfinished stories as the app. A deleted story frees its threat to get a new one. The byline badge updates on its next render.
- The story panel looks the issue up in `story` by its id and shows the threat to anyone who can read its page, as the user. The `rebar` issue property only decides where Jira shows the panel; Rebar never reads it, because anyone who can edit the issue can change it.
- "Open" means an accepted threat with no story, or whose story isn't done. The byline title doesn't count it: it counts every threat and story, such as "12 threats, 3 stories". The badge's dot shows it: red when a high or critical threat is open, amber when only lower ones are, green when every accepted threat's story is done, grey when the page changed since review. The tooltip says why.
- Markers: each sentence with a threat has a severity tag in the review's page gutter (CRITICAL, HIGH, MEDIUM or LOW), and each part on the map has a chip that counts its threats by severity in words ("1 crit · 1 high"), each in its severity's color, with a neutral "N dismissed" last. Neither shows a number on a threat.
- Story status colors: grey to do, blue in progress, green done. Changed and removed parts get a grey dotted outline until the new model is published.
- The merge reaches Jira through its own development integration and an automation rule ("pull request merged", then move to Done). No Bitbucket app is required.

## Drift

- On a page update, run extraction only and diff the new model against the reviewed one: components by name and type, flows by their ends. The redraw is first matched to the reviewed model by name, then by cited sentences, so only the edit shows. It reads only the reviewed section when the model was drawn for one, and compares a redraw of up to 20 parts; a first draft still stops at 15.
- Changed and removed parts get a grey dotted outline on the map, and so do both ends of a new, changed or removed flow. The map still shows the reviewed model, so a new part isn't on it: the banner names it. Threats whose cited sentence is gone get a note.
- **Check the changed parts** drafts for those parts only. Reviewed threats on unchanged parts are never touched.

## Rovo and MCP

- The Threat reviewer agent has five actions: `ship-check`, `decisions`, `list-threats` and `explain-threat` only read, and `draft-threats` drafts.
- The MCP server (`rebar-mcp`) offers six read-only tools: the four reading actions, plus `threat-stories` and `review-status`.
- Each action calls the same `api` operation as the macro, so it reads as the user, and drafting needs edit access. The page comes from where the user is in Confluence; a page id input is used only when there is none.
- The agent can draft and read; the MCP tools only read. Accepting a threat is always a person's action in the review view.

## Platform limits

- Resolvers and triggers 25 s; actions and web triggers 55 s; queue consumers up to 900 s.
- LLM: 100 requests and 500k tokens per minute per installation.
- Front-end invoke payloads 500 KB.
- Forge SQL: 1 GiB per installation; SELECT 5 s, writes 10 s.
- Custom UI cannot run WebAssembly, so the map uses a plain JavaScript layout library (dagre).
- Sharing links need a production deploy. Installing Rebar needs an organization admin, not a site admin, because it has Teamwork Graph scopes. A link-shared app cannot also be on the Marketplace.

Sources: [app compatibility](https://developer.atlassian.com/platform/forge/app-compatibility/), [LLM API](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-reference/), [LLM pricing](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/), [long jobs with Realtime](https://developer.atlassian.com/platform/forge/llm-long-running-process-with-forge-realtime/), [invocation limits](https://developer.atlassian.com/platform/forge/limits-invocation/), [SQL limits](https://developer.atlassian.com/platform/forge/limits-sql/), [byline item](https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-content-byline-item/), [Rovo MCP](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/), [distribution](https://developer.atlassian.com/platform/forge/distribute-your-apps/).

## Testing

- Unit tests for every validation rule, the severity grid, the drift diff and the layout input.
- Golden tests on made-up design pages. The Acme Outfitters refunds page must always yield the six threats below. The rule pack alone finds all six, with generic titles and parts. The rule pack's known limit: a control stated for one part of the system ("refunds need a second approver") counts for the whole page; the AI pass scopes controls to parts.
  - Refund amount can exceed the original charge (T, Refunds API)
  - Payment provider callback can be spoofed (S, payment provider)
  - Admin refunds leave no audit record (R, admin screen)
  - Refund endpoint has no rate limit (D, Refunds API)
  - Support agents can approve their own refunds (E, admin screen)
  - Refund records expose full card details (I, refunds database)
- An install test on a clean site using only the steps in the [README](../README.md#judge-steps).
