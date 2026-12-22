# Privacy policy

This policy covers the Rebar Forge app for Confluence and Jira. The app's developer, not Atlassian, is responsible for how Rebar handles your data.

## 1. What Rebar stores

Rebar stores this data when someone drafts or reviews a threat model:

- The page id, title and version, and the page's sentences as plain text.
- The drafted threats, and the parts and data flows the AI pass finds.
- After an edit to a page with a reviewed model: what changed, which threats lost their quoted sentence, and the edited page's parts and flows.
- Each review decision, with the dismiss reason and any edited threat text.
- The Atlassian account id of the person who drafted, reviewed or saved settings, and when.
- The Jira project, epic and issue type picked for stories, and the key and status of each story Rebar created.
- A count of AI passes per day.
- When someone clicks "Open the map on the design page" in a Jira story: their account id, the page id and the threat to open. The macro deletes it when that person next loads the page. If they don't within 10 minutes, the next such click by anyone deletes it.

Rebar does not store email addresses or display names.

## 2. Where it is stored

All of it is in Forge SQL, a database that Atlassian hosts for the app. Each site that installs Rebar gets its own database. Forge moves this data with the site when an admin pins the site to a data residency location.

Rebar has no servers of its own. The manifest declares no outside domains, so the app cannot send data anywhere outside Atlassian.

## 3. What is sent to the AI

When the AI pass runs, Rebar sends the page title, its sentences and the parts found in them to the Forge LLM API. That API runs models that Atlassian hosts. When someone edits a page that already has a reviewed model, Rebar also reads the edited page as the app, with no person present, and sends its text to the same API. With it go the names of the reviewed model's parts, which are not new data: they come from an earlier AI pass over the same page. Rebar sends no account ids or review decisions to it.

## 4. What is read from Teamwork Graph

When someone opens the full-screen review, Rebar asks Atlassian's Teamwork Graph who owns or edited the page. It reads the names and account ids of up to 25 people, as the person viewing, through a query registered ahead of time (`src/graph/page-context.ts`). The names show in that person's browser. The account ids only tell people apart there. Rebar stores none of it and does not send it to the AI. The browser console gets only a count or an error message.

## 5. What the app logs

Rebar's logs record page ids, counts and error messages. Rebar's code writes no page text to them. The developer can read these logs in the Forge developer console.

## 6. Who can see it

- Only people who can read the page see its threat model. Rebar checks this, as that person, each time the model loads.
- Only people who can edit the page can draft, accept or dismiss threats.
- When an editor creates Jira stories, each story quotes the sentences behind its threat and names the page. Jira's own permissions decide who sees the story.
- Rebar shares data with no one else.

## 7. How it is deleted

Uninstalling Rebar ends its access to the stored data. Atlassian keeps Forge hosted storage for 28 days after an uninstall, so the data can be restored on request. Jira stories that Rebar created stay in Jira until someone deletes them there.

Deleting a Confluence page does not delete its stored threat model. An organization admin who wants that data removed sooner can ask through the contact below.

## 8. Contact

Open an issue in this repository's issue tracker for any privacy question or request.
