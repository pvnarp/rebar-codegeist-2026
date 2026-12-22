# How it works

The short version of the flow, and where each piece of code lives. The screens and edge cases are in [product.md](product.md); the modules, AI pipeline and data model are in [architecture.md](architecture.md).

## The flow

```mermaid
flowchart TD
  page["Design page in Confluence"] --> draft["Rule pack and Forge LLM draft threats"]
  draft --> model["Threat model"]
  model --> review["Person accepts or dismisses"]
  review -->|"accepted, Medium or above"| stories["Jira stories"]
  stories --> status["Story status back on the card and byline"]
  agent["Threat reviewer agent in Rovo"] -.->|reads| model
```

1. **Draft.** Insert the **Rebar threat model** macro on a design page, publish, and choose **Draft threat model**. A built-in rule pack drafts STRIDE threats at once, each tied to a sentence on the page.
2. **Add the AI pass.** Within a minute or two, Forge LLM drafts more threats, tagged **AI**. Each is checked against the sentences it cites before it is shown.
3. **Review.** People who can edit the page accept, edit or dismiss each threat. People who can only view the page see the threats without the buttons.
4. **Create stories.** Each accepted threat at or above Medium (a setting) becomes one Jira story, created as you, with a "Why this story exists" panel.
5. **Record the review.** **Record review** writes a "Security review" section onto the design page: the date, the reviewer and every decision.
6. **Follow through.** Story status flows back to the cards. The byline counts threats and stories, and its dot is red while a high or critical accepted threat is open.
7. **Ask Rovo.** The Threat reviewer agent answers "Can we ship this page?", says who decided each threat, and explains or drafts threats. It cannot accept, dismiss or create stories: only a person can.

## How it's built

| Piece | What it does here | Where it lives |
| --- | --- | --- |
| Forge macro, Custom UI | The threat map, the review and the stories panel | [`static/map/`](../static/map) |
| Forge resolver | One `api` layer shared by every screen, the Rovo agent and the MCP tools | [`src/index.ts`](../src/index.ts), [`src/api/`](../src/api) |
| Forge SQL | Drafts, reviews, system models, story links and status | [`src/store/`](../src/store) |
| Rule pack | Known threat patterns and the severity grid | [`src/draft/`](../src/draft) |
| Forge LLM | The AI pass, run from a Forge events queue | [`src/draft/ai-pass.ts`](../src/draft/ai-pass.ts), [`src/draft/ai-job.ts`](../src/draft/ai-job.ts), [`prompts/`](../prompts) |
| Confluence byline item | The threat and story count, with a colored dot | [`src/api/byline.ts`](../src/api/byline.ts) |
| Jira | Stories, the "Why this story exists" panel, and status sync | [`src/jira/`](../src/jira), [`src/api/story-origin.ts`](../src/api/story-origin.ts), [`src/sync/stories.ts`](../src/sync/stories.ts) |
| Rovo agent and MCP server (Preview) | Five agent actions and six read-only MCP tools | [`manifest.yml`](../manifest.yml), [`src/api/rovo.ts`](../src/api/rovo.ts) |
| Teamwork Graph (Preview) | The design page's owners and editors, read as the viewer | [`src/graph/page-context.ts`](../src/graph/page-context.ts) |
| Forge Realtime | An open page updates when a story or a review changes | [`src/live/`](../src/live) |

Forge LLM is paid through Forge billing. Claude Sonnet drafts the threats, and Claude Haiku reads the system's parts and re-reads an edited page. It is capped at 20 passes per site per day.

## Sample pages

The design pages in [`samples/`](../samples/) and [`docs/evidence/`](evidence/) are made up, except one: [`sample-kep-277`](evidence/sample-kep-277.NOTICE.md) is an excerpt from Kubernetes KEP-277, not written by us (Apache 2.0, see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)).

Rebar is in development for [Codegeist 2026](https://codegeist2026.devpost.com/).
