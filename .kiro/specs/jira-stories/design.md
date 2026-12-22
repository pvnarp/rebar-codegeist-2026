# Design: Jira stories

As the code is on main. Planned parts are marked *Planned*.

## Flow

1. `setJiraTarget` (`src/api/jira-target.ts`) checks the payload with `parseJiraTarget` before any read, refuses non-editors, calls `checkProject` as the user, and saves the target with `saveTarget`.
2. `createStories` (`src/api/create-stories.ts`) loads the target and the saved draft, picks accepted threats with no story (`needsStory`), picks the issue type once (`storyIssueType`), reads the page location, and creates stories one at a time with `createIssue`. Each is saved with `saveStory` before the next. A `StoryRefused` (a 400 with Jira's field reasons) skips that story and goes on; it stops at 20 stories, at 15 seconds, or at any other `JiraError`, and returns a notice and the refused stories, which the macro lists with **Open in Jira** (the project's `/browse/<key>` page). A 403 names the project lead, read with Get project as the user, and a Jira admin.
3. Jira issue events reach `onIssueEvent` (`src/sync/stories.ts`). An update saves the status with `saveStoryStatus`, which ignores issues that are not in `story`. A delete calls `forgetStory`.
4. The hourly `catchUp` reads up to 100 unfinished stories with `readStatuses` as the app.
5. The byline calls `bylineProperties` (`src/api/byline.ts`), which reads `countPage` for the title and `countOpen` for the dot's color and the tooltip.
6. The story panel calls `loadStory`, which runs `loadStoryOrigin` (`src/api/story-origin.ts`): issue id from the context, page and threat from `findStory`, location read as the user (page first, then blog post on 404). Only then it loads the page's system model, kept only when `currentModel` finds it made from the latest draft's text, and the panel draws it as a small map with the threat's part outlined and no pins.
7. Cards link a story by its issue id, to Jira search on `id = <id>` (`static/map/src/links.ts`), so a moved story still opens. The key shown is the one saved at creation.

## Modules

| Path | Job |
|---|---|
| `src/api/jira-target.ts`, `create-stories.ts`, `byline.ts`, `story-origin.ts` | Operations |
| `src/jira/issues.ts` | `checkProject`, `storyIssueType`, `createIssue`, `readStatuses`, `parseStatus`, `JiraError`, `STORY_PROPERTY` |
| `src/jira/story-body.ts` | Plain-text summary and ADF description |
| `src/sync/stories.ts` | Issue events and hourly catch-up |
| `src/store/jira.ts`, `story-source.ts` | Target, stories, statuses, open counts, story lookup |
| `static/map/src/StoriesPanel.tsx`, `ThreatCard.tsx`, `StoryOriginPanel.tsx` | Stories form and button, story link and status, story panel |

## Forge modules and scopes

| Module | Key | In use |
|---|---|---|
| `confluence:contentBylineItem` with `dynamicProperties` | `rebar-byline` | Yes |
| `jira:issueContext` with `entityPropertyExists` on `rebar` | `rebar-story` | Yes |
| `trigger` on `avi:jira:updated:issue`, `avi:jira:deleted:issue`, `ignoreSelf` | `story-status` | Yes |
| `scheduledTrigger`, hourly | `story-catch-up` | Yes |
| `function` | `jira-issue`, `sync-stories`, `byline` | Yes |
| `app.compatibility` | Confluence required, Jira optional | Yes |

Scopes: `read:jira-work`, `write:jira-work`. Stories are created as the user through `requestJira`. Who accepted a threat goes in the story description as an ADF `mention` of their account id, so Jira shows the name and Rebar needs no user lookup scope (decided 2026-12-09).

## Data model (in use)

| Table | Key fields |
|---|---|
| `jira_target` | page_id (key), project_key, epic_key, updated_by, updated_at |
| `story` | page_id, threat_id (key), issue_id (indexed), issue_key, created_by, created_at |
| `story_status` | issue_id (key), category (`new`, `indeterminate`, `done`), name, updated_at |

Creating a story also appends an `event` row.

## Planned

- Merge loop: GitHub for Jira and an automation rule on the demo site (site setup, no code expected).

## Testing

| Test file | Covers |
|---|---|
| `tests/jira-api.test.ts` | `parseJiraTarget`, `setJiraTarget`, `createStories` (cap, budget, saves as created, partial create) |
| `tests/jira-issues.test.ts` | Project check, issue type, create, refused story, 403 message with the lead, status parsing |
| `tests/story-body.test.ts` | Story text |
| `tests/jira-store.test.ts` | Target, stories, status, `findStory`, `countOpen` |
| `tests/sync.test.ts` | Issue events, catch-up, byline |
| `tests/story-origin.test.ts` | Story panel, its system model |
| `tests/links.test.ts` | Story link by issue id, project link |
