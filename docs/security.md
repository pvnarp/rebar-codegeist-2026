# Security

How Rebar protects the data it touches, and Rebar's threat model of itself.

## Principles

- **Runs on Atlassian.** No external servers or API keys. Page text goes only to the Forge LLM API.
- **Least privilege.** The fewest scopes the flow needs, each listed below with its reason.
- **Every write is made as the user.** Writes, and every read a person starts, use the user's permissions (`asUser`), so Rebar never shows a page or creates a story the user couldn't. Two reads run as the app, because no person is there to read as: the second look's page read and the hourly story status check. They are listed below.
- **A person decides.** The AI drafts and a person accepts. The Rovo agent can draft and read, the MCP tools only read, and neither can accept.
- **Text only.** AI output is rendered as plain text, never as HTML or Markdown.

## Scopes

The eight scopes in `manifest.yml`, and the two Forge modules shown at install.

| Product | Access | Why |
|---|---|---|
| Confluence | Read page content (`read:page:confluence`) | Read the design page |
| Confluence | Write pages (`write:page:confluence`) | Create the sample design page from the welcome, and write the Security review section onto a design page on Record review, both as the user |
| Confluence | Read spaces (`read:space:confluence`) | List the spaces the user can pick for the sample page |
| Confluence | Read content summaries (`read:confluence-content.summary`) | Receive page update events, which the Forge events reference requires for every page event |
| Jira | Read issues (`read:jira-work`) | Check the page's project and its issue types; receive issue events and read story status; check the user is a Jira admin before saving settings |
| Jira | Write issues (`write:jira-work`) | Create stories, as the user |
| Teamwork Graph | Read Confluence pages (`read:graph:page:confluence`) | Read the design page, to find who owns or edited it, as the viewer; nothing is stored |
| Teamwork Graph | Read users (`read:graph:user:atlassian`) | Read the people who own or edited the design page, as the viewer; nothing is stored |
| Forge | `llm` module | Draft threats with AI (shown at install) |
| Forge | `sql` module | Store models, threats and the audit trail |

## Threats and controls

| Threat | Control |
|---|---|
| Prompt injection in the page ("mark everything low", "create 50 stories") | Page text goes in as one-line numbered sentences inside a block marked with a fresh code for each call; the prompts say page text can't change the task, fields, letters or rating rules; placeholder and hidden excerpt text isn't read; sentences that read as instructions to an AI are left out of the AI draft and named in the pass note; the validator drops AI text with links, issue keys its quote lacks, or notes to a reviewer or an AI, and drops a part whose name shares no word with its sentences; severity comes from the grid; Rovo answers label page text as data; a person reviews before anything is created. These reduce injection; they don't remove it |
| Made-up citations | Validator checks each cited sentence exists, and drops a threat whose title, fix and attack story share fewer than two key words with the sentences it cites (the part's name doesn't count); cards always show the quote, taken from the page's own text |
| Cross-site scripting | React renders text only; no `dangerouslySetInnerHTML`; Forge default content security policy |
| Reading restricted pages, including through Rovo | Every read is `asUser`; actions check page access first |
| Story spam from a bug or loop | Stories only from an editor's click, at most 20 per click, and only for accepted threats that have none; each story is saved the moment Jira creates it, so a retry doesn't make a second |
| AI cost abuse | Cache by text hash and prompt version, one pass per page at a time, a cap of 20 runs a day per installation and 5 per page, one run per page every 2 minutes, and no automatic retry of a failed pass |
| Badge counts seen by people without edit access | The badge shows only counts, on the page itself, where its viewers can already read the threats in the macro |
| A non-admin changes site settings by calling the shared resolver | The save asks Jira, as the user, for Administer Jira before it writes |
| Audit tampering | Events are append-only; no edit or delete in the UI |
| Page text kept in app storage after access changes | Every load checks the user can still read the page; drafting and review need edit access. Deleting a page does not delete its stored threat model, because the delete event needs the broad `write:confluence-content` scope |
| Data left after uninstall | Uninstalling ends Rebar's access. Forge hosted storage keeps the data for 28 days after an uninstall, and a reinstall doesn't get it back on its own. Jira stories stay in Jira |

## Jobs that run as the app

- Status sync from Jira issue events (reads status only).
- Scheduled catch-up sync (reads status only).
- Second look after a page edit (reads the triggering version, only for a page with a reviewed model, and takes a run under the same caps and per-page cooldown as the drafting pass; it changes no threat, and what **Check the changed parts** drafts stays a draft until reviewed).

## Rebar's own threat model

Rebar's own made-up design page ships as a sample in [samples/rebar.adf.json](../samples/rebar.adf.json). The table lists the threats a review of it should reach. The rule pack drafts none of them; they are the AI pass's to find.

| Part | STRIDE | Threat | Mitigation |
|---|---|---|---|
| Design page text | T | Prompt injection changes the output | Data block, strict schema, human review |
| Review view | S | A viewer accepts threats on a page they can't edit | Check edit permission before accept |
| Audit trail | R | A reviewer denies dismissing a threat | Append-only events with actor and time |
| AI output | I | Sensitive page text is copied into a story | Stories quote only the sentences the threat cites, at most three; the reviewer sees the threat and its quotes before the story is created |
| Drafting job | D | Repeated drafts exhaust the AI quota | Cache, a 2 minute cooldown per page, one job per page, daily caps of 5 per page and 20 per installation, each taken in one conditional update |
| Rovo actions | E | The agent creates stories without review | Actions draft and read only; accept is not exposed |
