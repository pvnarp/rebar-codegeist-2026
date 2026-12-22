# Setup

For developers: run, deploy and test Rebar from this repo. To only try the app, follow the [judge steps](../README.md#judge-steps).

## Install the tools

Runs directly on a Mac. Needs Node 24.15 or later (`engines` in `package.json`; the Forge runtime is `nodejs24.x`) and Homebrew. The commands below install gitleaks, the GitHub CLI and the Forge CLI.

```bash
gh repo clone pvnarp/rebar-codegeist-2026
cd rebar-codegeist-2026
git config core.hooksPath .githooks
brew install gitleaks gh
npm install -g @forge/cli@15.0.0
forge settings set usage-analytics false
npm ci
npm run build
```

The hooks path turns on the gitleaks pre-commit hook, which scans staged changes for secrets and refuses the commit when gitleaks is missing. Turning off Forge CLI usage analytics answers its first-run prompt, which otherwise blocks non-interactive commands such as an agent's.

## Forge credentials

Run every `forge` command in a `with-forge` shell.

Each session, run `scripts/with-forge.sh`. It asks for your Atlassian email and your Forge API token (the token is not shown), then opens a shell where `forge` commands work. The credentials live only in that shell's environment and are gone when you exit it. If Claude Code is installed, `scripts/with-forge.sh claude` starts it the same way. Check it with `forge whoami`.

## Deploy to a development site

Run these in a `with-forge` shell. Rebar is already registered, so do not run `forge register` here: it would give the app a new id, cut off from its current environments and data. To deploy your own copy, run `forge register` in it instead, which writes a new id to `app.id` in `manifest.yml`.

Use `npm run deploy:dev`, not `forge deploy` alone: it builds the static UIs first, so the screens are never stale.

```bash
npm run deploy:dev
forge install -e development --product confluence --site <your-site>.atlassian.net
forge install -e development --product jira --site <your-site>.atlassian.net
```

Jira is optional. Without the second install, Rebar drafts and reviews threats but cannot create stories.

A deploy that adds or removes a scope or a module such as `llm` makes a new major version. It stops until you run `forge deploy` again with `--approve MAJOR_VERSION_RULE`. Then run the install command again with `--upgrade` on each site, or the site stays on the old version.

Installing Rebar needs an **organization admin**, because it has Teamwork Graph scopes.

## Teamwork Graph context

New apps cannot send raw Cypher to Teamwork Graph, so Rebar runs one registered query by its key. **Until the query is registered and its key is set, the review shows "No page owners or editors found" on every page.**

The query returns the people who own or updated the design page, one `person` column of `AtlassianUser`. It is query A, `PAGE_CONTEXT_CYPHER` in [`src/graph/page-context.ts`](../src/graph/page-context.ts):

```cypher
MATCH (person:AtlassianUser)-[:atlassian_user_owns_confluence_page|atlassian_user_updated_confluence_page]->(page:ConfluencePage {ari: $pageId}) RETURN DISTINCT person
```

It has one parameter, `pageId`, the design page's ARI. In TWG Labs, give it the type **Entity ID (ARI)**. In the register call it is `{ "name": "pageId", "type": "ARI", "required": true }`, as in `PAGE_CONTEXT_PARAMS`.

The registered query's key lives only in the Forge variable `REBAR_TWG_PAGE_QUERY_KEY`. Never write the key value in any file, commit, issue or PR.

1. Register the query once for the app. Use [TWG Labs](https://teamwork-graph.atlassian.com/query-builder), or `POST /gateway/api/twg/cypher-queries` on your site with Rebar's `app.id`. Only a contributor on the app can register it. Try the Cypher in TWG Labs first. The comment above `PAGE_CONTEXT_CYPHER` gives the one alternative, editors only.
2. Wait about a minute. Until the query reaches every region, running it answers `QUERY_NOT_FOUND`.
3. In a `with-forge` shell, set the key for production: `forge variables set -e production REBAR_TWG_PAGE_QUERY_KEY <key>`. Then deploy to production: `npm run build`, then `forge deploy -e production`. The query belongs to the app, not to an environment, so the same key serves production and development.
4. Set the same key for development: `forge variables set -e development REBAR_TWG_PAGE_QUERY_KEY <key>`.
5. Deploy again with `npm run deploy:dev`. A Forge variable takes effect only on the next deploy to that environment.

## Rovo MCP server

Forge requires an `app.rovo` block for `rovo:mcp` from **Jan 5, 2027**, but Forge CLI 15.0.0 fails lint with it. Add this to `manifest.yml` before then, once the schema accepts it, and check it with `forge lint`:

```yaml
app:
  rovo:
    tag: rebar
    description: Threat models for Confluence design pages, with their review status and Jira stories.
    keywords:
      - threat-model
      - security-review
      - stride
```

## Tests

```bash
npm run check   # typecheck, lint, format check and tests
npm test        # the Vitest suite in tests/ only
npm run build   # builds both UIs into static/map/build and static/welcome/build
```

`npm run check` must pass before every commit. Rules for people and agents are in [CONTRIBUTING.md](../CONTRIBUTING.md) and [AGENTS.md](../AGENTS.md).

## What has been checked live

The numbers are the [judge steps](../README.md#judge-steps). The install and steps 1 to 5 were checked on a clean site. Steps 3, 7, 8 and 9 have run live on the demo site. The second look (step 6) has not been checked on a clean site.
