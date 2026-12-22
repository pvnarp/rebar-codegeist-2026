import {
  JiraError,
  StoryRefused,
  createIssue,
  storyIssueType,
  storyPriorities,
  type CreatedIssue,
} from "../jira/issues";
import { createdLine } from "../jira/created-notice";
import { storyDescription, storySummary } from "../jira/story-body";
import { readLocation } from "../page/read-page";
import { loadDraft as loadSaved } from "../store/drafts";
import { claimStory, loadTarget, releaseStory, saveStory } from "../store/jira";
import { loadSettings } from "../store/settings";
import {
  SEVERITIES,
  isAccepted,
  type JiraTarget,
  type MacroResponse,
  type RefusedStories,
  type ReviewedThreat,
  type Settings,
  type Severity,
} from "./types";
import {
  EDIT_ONLY,
  stateOf,
  withPage,
  type ContentContext,
} from "./macro-context";

/** Most stories one click creates, so a bug or a loop can't flood Jira. */
export const MAX_STORIES = 20;

/**
 * Stop starting new stories after this long, so the resolver finishes
 * well inside its 25 second limit. The rest wait for the next click.
 */
export const TIME_BUDGET_MS = 15_000;

const NO_TARGET = "Choose a Jira project for this page's stories first.";
const NOTHING_TO_CREATE =
  "Every accepted threat already has a story. Accept more threats to create more.";

/**
 * Creates a Jira story for each accepted threat of the page that doesn't
 * have one yet, as the current user. Each threat is claimed before Jira
 * is asked, so two clicks at the same moment make one story per threat,
 * and each story is saved as soon as Jira creates it, so a retry after a
 * failure never creates it twice. When
 * Jira refuses one story for its fields, the rest are still created and
 * each refusal is listed; any other refusal stops the click.
 *
 * @param context The Forge resolver context.
 * @param now The time the stories are created.
 * @param clock Milliseconds since some fixed point, to keep to the time
 *   budget.
 * @param timeZone The clicker's zone from their browser, for the date in
 *   each story; null shows it in UTC.
 * @returns The macro state with a notice on how it went, or a message.
 */
export function createStories(
  context: ContentContext,
  now: Date = new Date(),
  clock: () => number = Date.now,
  timeZone: string | null = null,
): Promise<MacroResponse> {
  return withPage(context, async (call) => {
    if (!call.access.canEdit) {
      return { ok: false, message: EDIT_ONLY };
    }
    const settings = await loadSettings();
    const target = targetFor(await loadTarget(call.id), settings);
    if (target === null) {
      return { ok: false, message: NO_TARGET };
    }
    const draft = await loadSaved(call.id);
    const accepted = (draft?.threats ?? []).filter(needsStory);
    const waiting = accepted.filter((threat) =>
      atLeast(threat.severity, settings.minSeverity),
    );
    const skipped = skipNote(accepted.length - waiting.length, settings);
    if (waiting.length === 0) {
      return {
        ok: false,
        message: skipped === "" ? NOTHING_TO_CREATE : skipped.trim(),
      };
    }
    const started = clock();
    const created: CreatedIssue[] = [];
    let elsewhere = 0;
    let failure: string | null = null;
    const refused: RefusedStories["stories"] = [];
    try {
      const issueTypeId = await storyIssueType(
        target.projectKey,
        target.issueType ?? settings.issueType,
      );
      const priorities = await storyPriorities(target.projectKey, issueTypeId);
      const page = await readLocation(call.type, call.id);
      for (const threat of waiting.slice(0, MAX_STORIES)) {
        if (clock() - started > TIME_BUDGET_MS) {
          break;
        }
        // Another click at the same moment is making this one.
        if (!(await claimStory(call.id, threat.id, call.accountId, now))) {
          elsewhere += 1;
          continue;
        }
        let issue;
        const priorityId = priorities[threat.severity];
        try {
          issue = await createIssue({
            projectKey: target.projectKey,
            issueTypeId,
            epicKey: target.epicKey,
            summary: storySummary(threat),
            description: storyDescription(
              threat,
              page,
              call.accountId,
              now,
              timeZone,
            ),
            ...(priorityId === undefined ? {} : { priorityId }),
          });
        } catch (error) {
          await releaseStory(call.id, threat.id);
          if (!(error instanceof StoryRefused)) {
            throw error;
          }
          refused.push({
            threatId: threat.id,
            title: threat.title,
            reason: error.message,
          });
          continue;
        }
        await saveStory(call.id, threat.id, issue, call.accountId, now);
        created.push(issue);
      }
    } catch (error) {
      if (!(error instanceof JiraError)) {
        throw error;
      }
      failure = error.message;
    }
    const state = await stateOf(call);
    if (!state.ok) {
      return state;
    }
    return {
      ...state,
      notice:
        notice(
          created.map(({ key }) => key),
          refused.length,
          waiting.length - elsewhere,
          failure,
        ) + skipped,
      ...(created.length === 0 ? {} : { created }),
      ...(refused.length === 0
        ? {}
        : { refused: { projectKey: target.projectKey, stories: refused } }),
    };
  });
}

/**
 * Where a page's stories go: the page's own Jira target, else the
 * project from Rebar settings, with no epic.
 *
 * @param page The page's own target, if set.
 * @param settings The site settings.
 * @returns The target, or null when neither is set.
 */
export function targetFor(
  page: JiraTarget | null,
  settings: Settings,
): JiraTarget | null {
  if (page !== null) {
    return page;
  }
  return settings.projectKey === null
    ? null
    : { projectKey: settings.projectKey, epicKey: null };
}

/** Whether a severity is at or above the lowest one that makes a story. */
export function atLeast(severity: Severity, lowest: Severity): boolean {
  return SEVERITIES.indexOf(severity) >= SEVERITIES.indexOf(lowest);
}

function skipNote(skipped: number, settings: Settings): string {
  if (skipped === 0) {
    return "";
  }
  const threats = skipped === 1 ? "accepted threat" : "accepted threats";
  return ` Skipped ${skipped} ${threats} below ${settings.minSeverity}, the lowest severity in Rebar settings.`;
}

/** Whether a threat is accepted and still waiting for its story. */
export function needsStory(threat: ReviewedThreat): boolean {
  return isAccepted(threat.review.status) && threat.story === null;
}

function notice(
  keys: string[],
  refused: number,
  waiting: number,
  failure: string | null,
): string {
  const created = keys.length;
  const made = created === 0 ? "No stories were created." : createdLine(keys);
  const done =
    refused === 0
      ? made
      : `${made} Jira refused ${refused} ${refused === 1 ? "story" : "stories"}; see why below.`;
  const left = waiting - created - refused;
  const rest =
    left === 0
      ? ""
      : failure === null
        ? ` ${left} more to create; click again.`
        : ` ${left} still to create.`;
  return failure === null ? done + rest : `${done}${rest} ${failure}`;
}
