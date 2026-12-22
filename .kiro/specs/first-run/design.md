# Design: first run

Built in the first-run PR, except install to first map on the demo site.

## Forge modules

| Module | Job |
|---|---|
| `confluence:globalPage` (route `welcome`) | Welcome. The module has no `useAsGetStarted`; fact-checked 2026-12-05 |
| `jira:adminPage` with `useAsConfig` | Settings |

Creating the sample page needs `write:page:confluence`, and picking its space needs `read:space:confluence`. New scopes make a major version and every site must consent again. See [docs/decisions.md, "Interface"](../../../docs/decisions.md#interface) for the welcome and sample page, and [docs/security.md, "Scopes"](../../../docs/security.md#scopes) for why each scope is needed.

## Code

| Path | Job |
|---|---|
| `static/welcome/` | Welcome and settings UI, with design tokens |
| `src/api/settings.ts`, `src/api/welcome.ts` | Settings load and save (save only for a Jira admin); create the sample page as the user |
| `src/page/sample-page.ts` | List spaces and create a page, as the user |
| `src/store/schema.ts`, `src/store/settings.ts` | `settings` table (one row) and `jira_target.issue_type`, by new migrations |
| `src/api/create-stories.ts`, `src/jira/issues.ts` | Use the settings project, story type and lowest severity |
| `samples/refunds-service.adf.json` | The sample page the welcome creates |
| `manifest.yml` | The two modules, a `welcome` resource and two scopes |

## Notes

- Decision 2026-11-11 gave each page its own project and epic in the macro. The settings project fills in only where a page has none; this is a reading to confirm with Pavan.
- The welcome's project and story type go to the sample page only, not to site settings, since a Confluence user may not be a Jira admin.
- The sample page has no macro in its body; the byline's **Threat model** opens the same view.
- Sequence the merge after [extraction](../extraction/tasks.md) (schema) and away from [live-pins](../live-pins/tasks.md) and [second-look](../second-look/tasks.md) (manifest).

## Testing

- Unit tests for settings parsing, the admin check, the lowest severity filter, the settings fallback, the welcome and page creation, with mocks. Nothing ran on a site.
