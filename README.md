<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/icon/rebar-app-icon.svg">
    <source media="(prefers-color-scheme: light)" srcset="static/icon/rebar-app-icon.svg">
    <img alt="Rebar app icon: a white rebar grid on a safety-orange tile" src="static/icon/rebar-app-icon.svg" width="96" height="96">
  </picture>
</p>

<h1 align="center">Rebar</h1>

<p align="center"><strong>Find the design flaw while it is still a sentence.</strong></p>

<p align="center">
  <a href="https://developer.atlassian.com/platform/forge/"><img alt="Built on Atlassian Forge" src="https://img.shields.io/badge/Built_on-Atlassian_Forge-0052CC?style=for-the-badge"></a>
  <a href="https://codegeist2026.devpost.com/"><img alt="Codegeist 2026: Apps for Software Teams" src="https://img.shields.io/badge/Codegeist_2026-Apps_for_Software_Teams-2B2D42?style=for-the-badge"></a>
  <a href="https://github.com/kirodotdev/KiroCrew"><img alt="Built with Claude Code and Kiro Crew" src="https://img.shields.io/badge/Built_with-Claude_Code_and_Kiro_Crew-7B3FE4?style=for-the-badge"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-1F6FEB?style=for-the-badge"></a>
</p>

Rebar reads a Confluence design page, drafts the security threats in it, and quotes the sentence each threat came from. A person accepts or dismisses each one. Every accepted threat at or above Medium (a setting) becomes a Jira story that says why it exists, and the design page shows when its story is done.

Why it matters: an insecure design can't be fixed by a perfect implementation (OWASP Top 10 2025, A06), and there is about one security person for every 24 developers (derived from BSIMM15). The design page is the last cheap place to catch a design flaw, so Rebar works there, on Atlassian's own infrastructure, with no outside server or API key.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/threat-model-card-dark.png">
    <img alt="The Rebar card on the sample refunds page: 13 of 13 threats reviewed, no open threats, 8 Jira stories" src="docs/images/threat-model-card.png" width="820">
  </picture>
</p>

<p align="center">
  <img alt="The full-screen review: the threat map, the page text with severity tags, and one accepted threat with its Jira story" src="docs/images/full-screen-review.png" width="820">
</p>

## Judge steps

**Install link:** https://developer.atlassian.com/console/install/761767d3-a01e-46f4-9ed9-ddc9feb3af76?signature=AYABeMtzmUEQy96AAcALKrVEFE8AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBCiWV%2BxYaMJq%2BfDsKSBAGbAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJwMzeG8ssUc7uxwaQIBEIA7HS7p3Dfc%2FFYi%2F5AxerHnEmTJD15h0YxhyeheF4iLZL0FUMVeTqSQdLFeIjRot%2BKvqw0RrQM4wtuw75kAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHOklCKaj%2FfnqhnnYDHUihDAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM1ReVfS3BGymHtzpSAgEQgDuuCebp2gSsZkJQjoETuqcaiAsR9CUwDgg1dJy1Uht8wECfuu%2BXlf%2BTQnglClnRVrgMPJfrVYgLGLU4QQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAc9gEOj7vLBQmdZR9YXnSQcAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzv4rbFxROkNjLNjV0CARCAO0NRHaWBB%2FsCRL70dWe0FOXkRCBVykmzB7w6li%2FRAlG8JG6NpqpM%2BqnsH9KVNAYSN%2B4XsnoA%2BatyUX1xAgAAAAAMAAAQAAAAAAAAAAAAAAAAAPSfjxiT42%2BYusbQrA15CWD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIdNOUFlYuK49d7nljC%2BEYGfUyRqO9ca4jmx7Zj6QxcXaIvoyGNC19TTAYZ3iHdYpri7j9QsrE4UAVYjuUUIE98Lwk%3D&product=confluence&product=jira

You need a Confluence Cloud site with Jira, and you must be an **organization admin**: Atlassian requires one to install an app with Teamwork Graph scopes, so a site admin is not enough. There are no API keys or servers to set up. Steps 7 and 9 also need Rovo on the site. Without it, skip them; the rest works the same.

1. Open the install link, pick your site, and approve Confluence and Jira as an organization admin.
2. In Confluence, open **Apps**, then **Rebar**. Pick a Jira project and a space, and click **Try it on a sample design page**.
3. On the sample page, click **Threat model** under the page title, then **Draft threat model**. Accept a few threats and click **Create stories**.
4. Click **Record review** on the threat model card, then reload the page. A Security review section at the end lists each accepted threat, with a **Story in Jira** link if it has a story, and each dismissed threat with its reason.
5. In Jira, move one of the new stories to Done. Back on the page, the threat's story status turns green and reads Done.
6. Optional: add a sentence to the sample page and publish. Changed parts get a grey dotted outline; click **Check the changed parts**.
7. Optional: on sites with Rovo, ask the **Threat reviewer** agent "Can we ship this page?"
8. Optional: in the full-screen review, pick a threat. **Page owners** under it lists the people who own or edited the design page, or says "No page owners or editors found". If the organization admin hasn't granted the Teamwork Graph scopes, **Page owners** shows empty with no error. The app owner, not judges, also does [a one-time setup](docs/setup.md#teamwork-graph-context); until then it finds no one.
9. Optional: on sites with Rovo, use Rebar's MCP tools from a custom agent in Rovo Studio:
   1. Select **Ask Rovo** on the top menu, open the agent selector and go to **Create agent**. Select **skip to manual step**. Or open an agent you made before.
   2. In the agent's **Tools** section, select **Add tools**.
   3. Under **Connected apps**, pick **Rebar**, select all six tools and select **Add**: **Ship check**, **Decisions**, **List threats**, **Explain a threat**, **Threat stories** and **Review status**.
   4. Name the agent and select **Publish**. Pick it in the agent selector and ask "Can we ship this page?" on the sample page.

   External MCP clients stay off. Do not turn on Rebar's tools under Connected apps in Atlassian Administration: the demo uses Rovo Studio only.

Rebar asks for [eight scopes](docs/security.md#scopes), and every write is made as you. It asks to edit pages (`write:page:confluence`) for two things: creating the sample design page, and **Record review**.

Not every step has been tried on a clean site: see [what has been checked live](docs/setup.md#what-has-been-checked-live).

## Built on

- **[Forge](https://developer.atlassian.com/platform/forge/):** Custom UI macro, page byline and Jira issue panel
- **[Forge LLM](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api/):** Claude Sonnet drafts the threats, Claude Haiku reads the system's parts
- **[Forge SQL](https://developer.atlassian.com/platform/forge/storage-reference/sql/), [Realtime](https://developer.atlassian.com/platform/forge/realtime/) and events queue**
- **[Rovo agent](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/)** and **[Rovo MCP server](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)** (Preview)
- **[Teamwork Graph](https://developer.atlassian.com/platform/teamwork-graph/)** (Preview)

## Evidence

Rebar drafted six sample pages, scored against answer keys. Each ran once, so another run may differ.

- The rule pack found all 14 threats expected of it.
- The AI pass found 14 of the 35 AI threats in the keys.
- Of the 46 threats Rebar added, 14 are fair and 32 are false alarms.

See [the results and their limits](docs/evidence/results.md) and [what it missed](docs/misses.md).

## Built with AI

Rebar was built with AI coding agents. Kiro Crew planned each feature as a spec and a task list, Claude Code workers on Opus wrote the code, and every pull request got a Kiro review before it merged, with OpenAI Codex reviewing the sensitive changes. Product direction, deploys and live testing on the demo site were done by hand.

## License

MIT. See [LICENSE](LICENSE). Runtime packages and their licenses are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

**More:** [How it works](docs/how-it-works.md), [Setup and tests](docs/setup.md), [Product](docs/product.md), [Architecture](docs/architecture.md), [Security](docs/security.md), [Decisions](docs/decisions.md), [Privacy](PRIVACY.md), [Terms](TERMS.md).
