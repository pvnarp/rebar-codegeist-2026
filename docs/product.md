# Product

How Rebar works from the user's side: the flow, the screens, edge cases, and what is out of scope. How it works inside is in [architecture.md](architecture.md).

## Flow

Write a design page, draft the threat model, review it, create stories, merge the fix, and watch the page update. When the page changes, Rebar asks only about what changed.

| # | Step | Where |
|---|---|---|
| 0 | Install from the sharing link. The welcome screen asks for a Jira project and offers a sample design page. | Confluence, Jira admin |
| 1 | The team writes the design page as usual and links the feature's epic. | Confluence page |
| 2 | **Draft threat model** from the page menu or the macro. Progress shows live. | Confluence page |
| 3 | The threat map appears. The review view shows the page text, the map and the threat cards. Each card is accepted, edited or dismissed with a reason. | Confluence page |
| 4 | **Create stories** turns accepted threats at or above Medium (a setting) into Jira stories under the epic, with acceptance criteria. | Jira |
| 5 | The page byline counts threats and stories, such as "12 threats, 4 stories", with a red dot while a high or critical accepted threat is open. | Confluence page |
| 6 | A developer opens a pull request with the story key in the branch name. Jira's development panel links it. | Code host, Jira |
| 7 | The PR merges, a Jira automation rule moves the story to Done, and the threat's story status on the design page turns green. | Code host, Jira, Confluence |
| 8 | The page is edited. Changed parts get a grey dotted outline, and **Check the changed parts** drafts threats for those parts only. | Confluence page |
| 9 | The Threat reviewer agent in Rovo answers "Can we ship this page?" with a verdict, the open accepted High or Critical threats and the three worst threats to review, says who decided each threat, answers "what's still open?", explains a threat, or drafts threats for the current page. It cannot accept. | Rovo |
| 10 | Six read-only actions are available as MCP tools to custom agents in Rovo Studio. | Rovo Studio |

Steps 6 and 7 need a code host linked to Jira. Without one, moving the story to Done by hand has the same effect on the page.

To try it, follow the judge steps in the [README](../README.md#judge-steps).

## Design rules

1. One threat card everywhere: title, STRIDE letter, severity, source quote, status.
2. Every threat shows the sentence it came from. No quote, no card.
3. Plain titles for developers. The STRIDE letter is a small tag with its question on hover.
4. Atlassian design tokens throughout, so the app looks native and supports dark mode. No Atlassian Design System components ([why](decisions.md#interface)).
5. Warn, don't block. At most four threats per part.

## Screens

| Screen | Surface | What it does |
|---|---|---|
| Welcome | Confluence global page | Pick a Jira project and story type; create the sample page. Install to first map in under a minute. |
| Threat map | Confluence macro | Before: one button and a line on what happens. During: four progress steps, with boxes appearing early. After: boxes, arrows, dashed trust boundaries, and a chip on each part that counts its threats by severity in words, such as "1 crit · 1 high". Top bar shows counts, **Review** and **Show dismissed**. |
| Review view | Full-screen modal | Page text, map and cards side by side. Each sentence with a threat has a severity tag (CRITICAL, HIGH, MEDIUM or LOW) in the page gutter. Selecting a card highlights its sentence and its part. Accept, edit or dismiss (not applicable, already handled, accepted risk, duplicate). An assumptions strip lists what the page didn't say. **Add a threat** for what the AI missed. The create button shows the count. |
| Story and issue panel | Jira | Story carries the attack story, mitigation, acceptance criteria and a link to the page. The panel "Why this story exists" shows the card and its quotes as they stand on the page, the part on a small map, the date it was accepted, and a link to the page, for people who can read the page. The story description says who accepted it and when, as a Jira mention. |
| Byline badge | Confluence byline | "12 threats, 3 stories": every threat on the page and every story made. The dot is red if a high or critical accepted threat is open, amber for lower, green when all done, grey after an edit. The tooltip says why. |
| Second look | Confluence macro | Banner "2 parts changed since review", grey dotted outlines on changed parts, and a note on threats whose sentence was removed. |
| Settings | Jira admin page | Jira project, story type, lowest severity that becomes a story (default Medium), show dismissed by default. |
| Rovo chat | Rovo | Short answers in the same card format. |

## States and edge cases

| Situation | Behavior |
|---|---|
| Page doesn't look like a design | Nothing is saved and no AI pass runs. A note says Rebar looks for the parts of a system, the data they hold and who uses them, with a link to the sample design page and **Draft anyway**. |
| A draft finds no threats | "No cracks found", with what was read, which checks ran, and to add detail and **Redraft open threats**. |
| Page under about 150 words | Draft allowed, with a note that short pages give weaker drafts and what to add. |
| Page covers several systems (over 15 parts) | Ask which section to model, using the page headings. |
| Page is mostly a diagram image | Explain that Rebar reads text and what to add. |
| Page not in English | Draft runs, with a note that results may be weaker. |
| No Jira project set | The stories panel asks for a project key before it offers the create button. |
| No permission to create issues | Say which project and who can fix it. |
| Required fields Rebar doesn't fill | Create the stories Jira accepts, list the ones it refuses, offer **Open in Jira**. |
| No epic on the page | Ask for one, or create stories without one. |
| Story deleted | Threat returns to accepted with **Create again**. |
| Story moved to another project | Follow it; links use the issue id. |
| Same page drafted twice | Cached result. A changed page goes to the second look. |
| Two reviewers at once | Each action saves on its own; cards refresh when someone else changes them. |
| AI slow or out of quota | No retry. The pass is skipped and Rebar says "AI pass skipped", with the rule pack's threats. |
| AI output fails validation twice | Show what passed, with a note that some drafts were left out. |
| Viewer without edit rights | Read-only map and cards. |
| Rovo not on the site | The agent is absent; nothing else changes. |
| App reinstalled | Fresh start. |

## Out of scope

| Left out | Why |
|---|---|
| Reading diagrams from images | Unreliable, and a wrong part spoils every threat after it. |
| Stories without review | The review step is the product. |
| Blocking merges by default | Teams turn off tools that block them. |
| Privacy threats (LINDDUN) | Doubles the output and the review work. A later option. |
| Code scanning | Scanners already do it, and design flaws aren't in code yet. |
| A Bitbucket app with a merge check | Forge can't combine Bitbucket with Confluence and Jira in one app. |
| An audit record screen | Left out of this build. Every review action is stored, and **Record review** writes the decisions onto the page. |
| A separate web app or dashboard | Leaving Confluence and Jira breaks the thread. |
| Org-wide coverage dashboard | A second product. |
