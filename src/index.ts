import { makeResolver } from "@forge/resolver";
import { bylineProperties, type BylineProperties } from "./api/byline";
import { createStories } from "./api/create-stories";
import {
  draftThreats,
  startFirstDraft,
  startPastedDraft,
} from "./api/draft-threats";
import { addThreat, editThreat } from "./api/edit-threat";
import { graphQuery } from "./api/graph-query";
import { setJiraTarget } from "./api/jira-target";
import { liveChannel } from "./api/live-channel";
import {
  decisionsAction,
  draftThreatsAction,
  explainThreatAction,
  listThreatsAction,
  reviewStatusAction,
  shipCheckAction,
  threatStoriesAction,
} from "./api/rovo";
import { runAiPass } from "./draft/ai-job";
import { catchUp, onIssueEvent } from "./sync/stories";
import { loadDraft } from "./api/load-draft";
import { openFromStory, openedThreat } from "./api/open-request";
import { recordReview } from "./api/record-review";
import { redraftPreview } from "./api/redraft-preview";
import { reviewThreat } from "./api/review-threat";
import { checkChangedParts } from "./api/second-look";
import {
  listSections,
  modelSection,
  pageBlocks,
  sentenceSections,
} from "./api/sections";
import { loadSettingsFor, saveSettingsFor } from "./api/settings";
import { loadStoryOrigin } from "./api/story-origin";
import { createPastedPage, createSamplePage, loadWelcome } from "./api/welcome";
import type { Definitions } from "./api/types";
import { zoneFrom as zoneOf } from "./api/dates";
import { migrate as applyMigrations } from "./store/schema";
import {
  isSecondLook,
  onPageUpdated,
  runSecondLook,
} from "./triggers/page-events";

export const handler = makeResolver<Definitions>({
  loadDraft: ({ context }) => loadDraft(context),
  draftThreats: ({ context, payload }) =>
    draftThreats(context, new Date(), payload),
  redraftPreview: ({ context }) => redraftPreview(context),
  reviewThreat: ({ context, payload }) => reviewThreat(context, payload),
  editThreat: ({ context, payload }) => editThreat(context, payload),
  addThreat: ({ context, payload }) => addThreat(context, payload),
  setJiraTarget: ({ context, payload }) => setJiraTarget(context, payload),
  createStories: ({ context, payload }) =>
    createStories(context, new Date(), Date.now, zoneOf(payload)),
  loadStory: ({ context }) => loadStoryOrigin(context),
  liveChannel: ({ context }) => liveChannel(context),
  loadSettings: ({ payload }) => loadSettingsFor(payload),
  saveSettings: ({ context, payload }) => saveSettingsFor(context, payload),
  loadWelcome: ({ context }) => loadWelcome(context),
  createSamplePage: ({ context, payload }) =>
    createSamplePage(context, payload, new Date(), startFirstDraft),
  createPastedPage: ({ context, payload }) =>
    createPastedPage(context, payload, new Date(), startPastedDraft),
  listSections: ({ context }) => listSections(context),
  sentenceSections: ({ context }) => sentenceSections(context),
  pageBlocks: ({ context }) => pageBlocks(context),
  openFromStory: ({ context }) => openFromStory(context),
  openedThreat: ({ context }) => openedThreat(context),
  modelSection: ({ context, payload }) => modelSection(context, payload),
  checkChangedParts: ({ context }) => checkChangedParts(context),
  recordReview: ({ context, payload }) =>
    recordReview(context, new Date(), zoneOf(payload)),
  graphQuery: ({ context }) => graphQuery(context),
});

/**
 * Applies the schema when the app is installed or upgraded, so the first
 * person to open the macro doesn't wait for it.
 *
 * @returns Resolves when the schema is current.
 */
export function migrate(): Promise<void> {
  return applyMigrations();
}

/**
 * Runs one queued AI pass, or the model call of a second look.
 *
 * @param event The queue event.
 * @returns Resolves when the result has been saved or its failure recorded.
 */
export function aiDraft(event: { body?: unknown }): Promise<void> {
  return isSecondLook(event.body) ? runSecondLook(event) : runAiPass(event);
}

/**
 * Keeps story statuses current from Jira issue events.
 *
 * @param event The trigger event.
 * @returns Resolves when the status has been saved.
 */
export function jiraIssue(event: unknown): Promise<void> {
  return onIssueEvent(event);
}

/**
 * Hourly catch-up of story statuses, for events that were missed.
 *
 * @returns Resolves when the statuses have been read.
 */
export async function syncStories(): Promise<void> {
  const count = await catchUp();
  if (count > 0) {
    console.info(`Caught up ${String(count)} story statuses`);
  }
}

/**
 * The page byline badge with the open-threat count.
 *
 * @param payload The byline payload from Confluence.
 * @returns The badge title and tooltip.
 */
export function byline(payload: unknown): Promise<BylineProperties> {
  return bylineProperties(payload);
}

/**
 * The second look after a page edit.
 *
 * @param event The trigger event.
 * @returns Resolves when the comparison has been saved.
 */
export function pageUpdated(event: unknown): Promise<void> {
  return onPageUpdated(event);
}

/** Rovo action: list the threats on a page. */
export const rovoListThreats = listThreatsAction;

/** Rovo action: explain one threat. */
export const rovoExplainThreat = explainThreatAction;

/** Rovo action: draft the threat model for a page. */
export const rovoDraftThreats = draftThreatsAction;

/** Rovo action: whether the page can ship, and why. */
export const rovoShipCheck = shipCheckAction;

/** Rovo action: who decided on each threat, when and why. */
export const rovoDecisions = decisionsAction;

/** Rovo action: the Jira stories made from one threat. */
export const rovoThreatStories = threatStoriesAction;

/** Rovo action: where the review of a page's threat model stands. */
export const rovoReviewStatus = reviewStatusAction;
