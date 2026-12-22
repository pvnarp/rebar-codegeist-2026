import { parseStatus, readStatuses } from "../jira/issues";
import { announce } from "../live/page-channel";
import { forgetStory, saveStoryStatus, unfinishedStories } from "../store/jira";
import { findStory } from "../store/story-source";

/** Stories the hourly catch-up checks per run; Jira search takes 100. */
export const CATCH_UP_BATCH = 100;

/**
 * Handles a Jira issue event. An update records the issue's status if it
 * is a Rebar story; a delete forgets the story, so its threat can get a
 * new one. Either way the story's page hears of it, so an open macro
 * reloads. It runs as the app and reads only the event.
 *
 * @param event The trigger event, not yet checked.
 * @param now The clock.
 */
export async function onIssueEvent(
  event: unknown,
  now: () => Date = () => new Date(),
): Promise<void> {
  const { eventType, issue } =
    typeof event === "object" && event !== null
      ? (event as { eventType?: unknown; issue?: unknown })
      : {};
  const { id, fields } =
    typeof issue === "object" && issue !== null
      ? (issue as { id?: unknown; fields?: { status?: unknown } })
      : {};
  if (typeof id !== "string" || !/^\d+$/.test(id)) {
    return;
  }
  if (eventType === "avi:jira:deleted:issue") {
    const source = await findStory(id);
    if (source !== null && (await forgetStory(id))) {
      console.info(`Forgot the deleted story ${id}`);
      await announce(source.pageId, {
        kind: "story",
        issueId: id,
        status: "deleted",
      });
    }
    return;
  }
  const status = parseStatus(fields?.status);
  if (status === null) {
    return;
  }
  const source = await findStory(id);
  if (
    source !== null &&
    (await saveStoryStatus(id, status.category, status.name, now()))
  ) {
    await announce(source.pageId, {
      kind: "story",
      issueId: id,
      status: status.category,
    });
  }
}

/**
 * Re-reads the status of unfinished stories, in case an event was missed.
 * It never forgets a story: an issue Jira doesn't return may only be one
 * the app can't see.
 *
 * @param now The clock.
 * @returns How many statuses were read.
 */
export async function catchUp(
  now: () => Date = () => new Date(),
): Promise<number> {
  const ids = await unfinishedStories(CATCH_UP_BATCH);
  if (ids.length === 0) {
    return 0;
  }
  const statuses = await readStatuses(ids);
  for (const [id, status] of statuses) {
    await saveStoryStatus(id, status.category, status.name, now());
  }
  return statuses.size;
}
