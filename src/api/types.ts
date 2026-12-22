/** Types shared by the resolvers and the Custom UI. */

import type { PartChange } from "../drift/diff";
import type { SavedSystemModel } from "../extract/model";
import type { PageBlock } from "../page/page-blocks";

export type { PageBlock } from "../page/page-blocks";

/** One STRIDE category, by its letter. */
export type Stride = "S" | "T" | "R" | "I" | "D" | "E";

/** Each STRIDE letter as the words people read. */
export const STRIDE_WORDS: Record<Stride, string> = {
  S: "Spoofing",
  T: "Tampering",
  R: "Repudiation",
  I: "Information disclosure",
  D: "Denial of service",
  E: "Elevation of privilege",
};

export type Level = "low" | "medium" | "high";

export type Severity = "Low" | "Medium" | "High" | "Critical";

/** A sentence of the design page, numbered in page order (`s1`, `s2`, ...). */
export interface Sentence {
  sid: string;
  text: string;
}

/** A likelihood or impact level with the one-line reason behind it. */
export interface Rating {
  level: Level;
  why: string;
}

export interface Threat {
  id: string;
  /** What the threat is about, such as "Inbound callback". */
  part: string;
  stride: Stride;
  title: string;
  attackStory: string[];
  likelihood: Rating;
  impact: Rating;
  severity: Severity;
  /** Ids of the sentences that caused the threat. Never empty. */
  source: string[];
  mitigation: string;
  acceptanceCriteria: string[];
  /** Whether the rule pack or the AI pass found the threat, or a person added it. */
  origin: "rule" | "ai" | "person";
}

export interface Draft {
  pageTitle: string;
  pageVersion: number;
  sentences: Sentence[];
  threats: Threat[];
  /** Plain notes for the reader, such as a warning that the page is short. */
  notes: string[];
}

/**
 * Where a person's review of a threat stands. An edited threat is an
 * accepted one whose text a person changed.
 */
export type ThreatStatus = "draft" | "accepted" | "edited" | "dismissed";

/**
 * Whether a review accepts the threat, as is or edited, so it can become
 * a story and counts toward the open threats.
 *
 * @param status The review status.
 * @returns True for accepted and edited.
 */
export function isAccepted(status: ThreatStatus): boolean {
  return status === "accepted" || status === "edited";
}

/** How many threats wait for review, and how many have each decision. */
export interface ReviewCounts {
  /** No decision yet: the page card's "N threats to review". */
  toReview: number;
  /** Accepted as is or edited. */
  accepted: number;
  dismissed: number;
}

/**
 * Counts threats by review state. The page card's headline and the Rovo
 * list-threats action both count this way, so their numbers match.
 *
 * @param threats Every threat on the page.
 * @returns The counts; they add up to the number of threats.
 */
export function reviewCounts(
  threats: readonly { review: { status: ThreatStatus } }[],
): ReviewCounts {
  const counts: ReviewCounts = { toReview: 0, accepted: 0, dismissed: 0 };
  for (const { review } of threats) {
    if (review.status === "draft") {
      counts.toReview += 1;
    } else if (review.status === "dismissed") {
      counts.dismissed += 1;
    } else {
      counts.accepted += 1;
    }
  }
  return counts;
}

/**
 * The threats still waiting for a decision, worst first, list order among
 * equals. The page card's "Fix this first" is the first of these, and the
 * Rovo ship answer names them in this order, so the two agree.
 *
 * @param threats Every threat on the page, in list order.
 * @returns A new list; dismissed and decided threats are left out.
 */
export function openWorstFirst<
  T extends { severity: Severity; review: { status: ThreatStatus } },
>(threats: readonly T[]): T[] {
  return threats
    .filter(({ review }) => review.status === "draft")
    .sort(
      (a, b) => SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity),
    );
}

/** Why a person dismissed a threat. */
export const DISMISS_REASONS = [
  "not_applicable",
  "already_handled",
  "accepted_risk",
  "duplicate",
] as const;

export type DismissReason = (typeof DISMISS_REASONS)[number];

/** A person's decision on a threat, and who made it. */
export interface Review {
  status: ThreatStatus;
  dismissReason: DismissReason | null;
  /** Atlassian account id of the reviewer. */
  reviewedBy: string | null;
  /** ISO 8601 time of the review. */
  reviewedAt: string | null;
  /**
   * The reviewer's time zone at the review, checked when saved. Every
   * accepted date is the day in this zone. Null, or absent, on reviews
   * saved before Rebar kept it: their day is in UTC.
   */
  reviewedZone?: string | null;
}

/** Jira's status categories: to do, in progress and done. */
export type StatusCategory = "new" | "indeterminate" | "done";

/** The Jira story created for an accepted threat. */
export interface Story {
  /** The Jira issue id. It stays the same when the story moves project. */
  id: string;
  /** The issue key, such as `SBX-12`, as it was when Rebar created it. */
  key: string;
  /** Where the story stands, as of the latest Jira event. */
  status: StatusCategory;
  /** The status as Jira names it, such as "In Review", once known. */
  statusName: string | null;
}

/** A saved threat with its review. */
export interface ReviewedThreat extends Threat {
  /** The text of each source sentence when a draft last found the threat. */
  quotes: string[];
  review: Review;
  /** False when the latest draft no longer found this threat. */
  current: boolean;
  /** The story created for it, once one has been. */
  story: Story | null;
  /**
   * A hash of its stored text and severity, set on every threat loaded
   * from the store. An accept sends it back.
   */
  bodyHash?: string;
}

/** Where a page's stories go in Jira. */
export interface JiraTarget {
  projectKey: string;
  /** The epic stories are created under, if any. */
  epicKey: string | null;
  /** The story type set for this page, by name; absent for the default. */
  issueType?: string;
}

/** The lowest severities a story can be made from, least severe first. */
export const SEVERITIES: readonly Severity[] = [
  "Low",
  "Medium",
  "High",
  "Critical",
];

/** Site defaults a Jira admin sets on the Rebar settings page. */
export interface Settings {
  /** The Jira project for pages that have none of their own. */
  projectKey: string | null;
  /** The story type, by name; null for the automatic pick. */
  issueType: string | null;
  /** Accepted threats below this severity don't become stories. */
  minSeverity: Severity;
  /** Whether the macro shows dismissed threats when it opens. */
  showDismissed: boolean;
}

/** Settings as loaded, with whether the user may change them. */
export type SettingsResponse =
  | { ok: true; settings: Settings; canChange: boolean }
  | { ok: false; message: string };

/** A request to change the settings, not yet checked. */
export interface SettingsRequest {
  projectKey: string;
  issueType: string;
  minSeverity: string;
  showDismissed: boolean;
}

/** A Confluence space the sample page can go in. */
export interface SpaceChoice {
  id: string;
  key: string;
  name: string;
  /** Set on the current user's own personal space. */
  personal?: true;
}

/** A Jira project the welcome lists. */
export interface ProjectChoice {
  key: string;
  name: string;
}

/** A sample design page the welcome offers. */
export interface SampleChoice {
  id: string;
  title: string;
  /** One line on what the sample shows. */
  summary: string;
  /** A short tag for the welcome card, such as "Start here". */
  tag: string;
  /**
   * The threats its answer key in docs/evidence expects, by severity: the
   * rule-pack findings the key calls right, plus its expected AI risks.
   * Written before any live run, so a real draft can differ.
   */
  expected: Record<Lowercase<Severity>, number>;
  /**
   * Its three most severe expected threats from the same answer key, each
   * with the design sentence it cites, most severe first.
   */
  top: PreviewThreat[];
}

/** One expected threat the welcome preview lists for a sample. */
export interface PreviewThreat {
  title: string;
  severity: Severity;
  /** The exact design sentence the answer key cites for it. */
  cite: string;
}

/** What the welcome screen shows. */
export type WelcomeResponse =
  | {
      ok: true;
      spaces: SpaceChoice[];
      projects: ProjectChoice[];
      /**
       * Why Jira's projects couldn't be listed, to show in place of the
       * list; null when Jira answered, even with no projects.
       */
      projectTrouble: string | null;
      samples: SampleChoice[];
      settings: Settings;
      /** The Jira project the site last used for Rebar stories, if any. */
      recentProjectKey: string | null;
    }
  | { ok: false; message: string };

/**
 * A request to create a sample page, not yet checked. An empty project
 * key means no Jira project yet.
 */
export interface SampleRequest {
  spaceId: string;
  sampleId: string;
  projectKey: string;
}

/** A request to make a page from pasted design text, not yet checked. */
export interface PasteRequest {
  spaceId: string;
  projectKey: string;
  title: string;
  text: string;
}

/**
 * The page Rebar created, and whether the Rebar macro is on it, or a
 * message.
 */
export type SampleResponse =
  | {
      ok: true;
      pageUrl: string;
      macro: boolean;
      /** Whether the page's first draft was started for the person. */
      drafted: boolean;
      /** Set when the draft started but no AI pass was queued for it. */
      aiSkipped?: true;
    }
  | { ok: false; message: string };

/**
 * A draft as saved, with the reviews made since. Its sentences stay in
 * the store; each threat carries its own quotes.
 */
export interface SavedDraft extends Omit<Draft, "threats" | "sentences"> {
  threats: ReviewedThreat[];
  /** When the latest draft was saved, in ISO 8601; absent when unknown. */
  draftedAt?: string;
}

/**
 * A request to change the review of one threat. An accept carries the
 * bodyHash of the threat the reviewer saw, so a threat whose text has
 * changed since is not accepted unseen.
 */
export type ReviewRequest = (
  | { threatId: string; decision: "accept"; bodyHash: string }
  | { threatId: string; decision: "reopen" }
  | { threatId: string; decision: "dismiss"; reason: DismissReason }
) &
  ZoneRequest;

/** The text of a threat a person can change. */
export type ThreatText = Pick<
  Threat,
  "title" | "attackStory" | "mitigation" | "acceptanceCriteria"
>;

/** A request to change the text of one threat. */
export interface EditRequest extends ThreatText, ZoneRequest {
  threatId: string;
}

/** A threat a person adds, with the page sentence it comes from. */
export interface AddThreatRequest extends ThreatText, ZoneRequest {
  part: string;
  stride: Stride;
  likelihood: Level;
  impact: Level;
  /** Ids of the page sentences it comes from. Never empty. */
  source: string[];
}

/** Where the AI pass for a page stands. */
export type AiStatus = "queued" | "running" | "done" | "failed";

/** The latest AI pass for a page. */
export interface AiPass {
  status: AiStatus;
  /** How many threats the pass added, once it is done. */
  threatCount: number;
  /**
   * A plain note on why the pass failed or was skipped, or, once done,
   * that the checks left some threats out.
   */
  message: string | null;
  /** When the pass was asked for, in ISO 8601; null for older passes. */
  startedAt?: string | null;
  /** AI runs the site has left today. */
  runsLeft?: number;
  /** How many AI drafts Rebar's checks removed, once the pass is done. */
  dropped?: number;
}

/** What changed on the page since its threat model was reviewed. */
export interface SecondLook {
  /** The edited page version. */
  pageVersion: number;
  changes: PartChange[];
  /** Ids of threats whose cited sentence was removed. */
  removedQuotes: string[];
}

/**
 * A second look that isn't ready: still comparing the edited page, or
 * failed with the message the card shows.
 */
export type SecondLookStatus =
  { status: "comparing" } | { status: "failed"; message: string };

/** What the macro shows: the saved draft, if any, and what the user may do. */
export interface MacroState {
  draft: SavedDraft | null;
  /** The page sentences the latest draft read, in page order; empty before one. */
  sentences: Sentence[];
  /** The latest AI pass, if one has been asked for. */
  ai: AiPass | null;
  /**
   * The parts, flows and trust boundaries the extraction pass found in
   * the text the latest draft read; null before it has.
   */
  model: SavedSystemModel | null;
  /**
   * What changed since review, when the page was edited after the shown
   * model; null otherwise.
   */
  secondLook: SecondLook | null;
  /**
   * A second look for the shown model that is queued, running or failed.
   * Absent when there is none or it is ready (then secondLook is set).
   */
  secondLookStatus?: SecondLookStatus;
  /** Where the page's stories go, once someone has set it. */
  jira: JiraTarget | null;
  /** Whether the user can edit the page, and so draft and review. */
  canEdit: boolean;
}

/**
 * The macro's state after an operation. A `notice` reports how an
 * operation went when it only partly succeeded, such as stories that
 * Jira refused.
 */
export type MacroResponse =
  | {
      ok: true;
      state: MacroState;
      notice?: string;
      refused?: RefusedStories;
      /** The stories this click created, in order, so the notice can link them. */
      created?: { id: string; key: string }[];
      /** Set when the page wasn't drafted because it doesn't look like a design. */
      notDesign?: true;
    }
  | { ok: false; message: string };

/** A request to draft, not yet checked. */
export interface DraftRequest {
  /** Draft even when the page doesn't look like a design. */
  anyway?: boolean;
}

/**
 * What a redraft would do with the AI pass, checked before it runs:
 * `unchanged`, the page text has a done pass, so none runs; `runs`, it
 * takes one run; `wait`, the page's 2-minute gap holds it back; `none-left`,
 * the page's or the site's daily cap is used; `no-ai`, the page is empty or
 * too long for one; `not-design`, the page fails the design check, so the
 * redraft saves nothing and asks for no pass.
 */
export interface RedraftPreview {
  ai: "unchanged" | "runs" | "wait" | "none-left" | "no-ai" | "not-design";
  /** AI runs the page may still start today: the lower of page and site. */
  runsLeft: number;
  /** Milliseconds until the 2-minute gap ends; only set for `wait`. */
  waitMs?: number;
}

/** The redraft check, or a message to show. */
export type RedraftPreviewResponse =
  { ok: true; preview: RedraftPreview } | { ok: false; message: string };

/** Stories Jira refused on one click, with why, so people can make them by hand. */
export interface RefusedStories {
  /** The Jira project the stories were for. */
  projectKey: string;
  stories: { threatId: string; title: string; reason: string }[];
}

/** Where a macro listens for its page's changes. */
export interface LiveChannel {
  channel: string;
  /** A subscribe-only Realtime token for this page's channel. */
  token: string;
}

/** The page's live channel, or a message when it can't be used. */
export type LiveResponse =
  { ok: true; live: LiveChannel } | { ok: false; message: string };

/** A request to set where the page's stories go. */
export interface JiraTargetRequest {
  projectKey: string;
  epicKey: string;
}

/** The threat a Jira story was created for, as its story panel shows it. */
export interface StoryOrigin {
  /** The threat as it stands on the page now, without its story. */
  threat: ReviewedThreat;
  pageTitle: string;
  /** The page's web address, or null when Confluence doesn't give one. */
  pageUrl: string | null;
  /**
   * The parts, flows and trust boundaries of the page's latest draft;
   * null when there is none.
   *
   * shortcut: the panel no longer draws a map, so nothing reads this;
   * drop it in the Dec 16 cleanup.
   */
  model: SavedSystemModel | null;
}

/** What the story panel shows: the threat, or a message. */
export type StoryResponse =
  { ok: true; origin: StoryOrigin } | { ok: false; message: string };

/** A page section the reader can pick to model, by heading. */
export interface SectionChoice {
  /** Its place in the list, which the pick sends back. */
  index: number;
  /** The heading, or null for the text before the first heading. */
  heading: string | null;
  sentences: number;
}

/** The sections of the page, or a message. */
export type SectionsResponse =
  { ok: true; sections: SectionChoice[] } | { ok: false; message: string };

/** A heading of the page and the sentence ids under it. */
export interface SentenceSection {
  /** The heading text, or null for the text before the first heading. */
  heading: string | null;
  from: string;
  to: string;
}

/**
 * The page's sections by sentence id. Empty when the page text changed
 * since the latest draft, so the ids would point at other sentences.
 */
export type SentenceSectionsResponse =
  { ok: true; sections: SentenceSection[] } | { ok: false; message: string };

/**
 * The page as the full-screen review draws it: its sections, and its
 * blocks, or null when the page changed since the draft or its blocks
 * don't match the draft's reading (the review then shows one row per
 * sentence).
 */
export type PageBlocksResponse =
  | { ok: true; sections: SentenceSection[]; blocks: PageBlock[] | null }
  | { ok: false; message: string };

/**
 * The clicker's time zone, from their browser's Forge context, for the
 * dates Rebar writes. Not yet checked.
 */
export interface ZoneRequest {
  timeZone?: string;
}

/** A request to model one section, not yet checked. */
export interface SectionRequest {
  index: number;
}

/** Whether the Jira panel's request to open a threat was kept. */
export type OpenRequestResponse = { ok: true } | { ok: false; message: string };

/** The threat a Jira story asked the macro to open, if one is waiting. */
export type OpenThreatResponse =
  { ok: true; threatId: string | null } | { ok: false; message: string };

/** The resolver functions the Custom UI can call, with their results. */
// A type alias, because @forge/bridge needs it to fit a Record type.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type Definitions = {
  loadDraft: () => MacroResponse;
  draftThreats: (request: DraftRequest) => MacroResponse;
  redraftPreview: () => RedraftPreviewResponse;
  reviewThreat: (request: ReviewRequest) => MacroResponse;
  editThreat: (request: EditRequest) => MacroResponse;
  addThreat: (request: AddThreatRequest) => MacroResponse;
  setJiraTarget: (request: JiraTargetRequest) => MacroResponse;
  createStories: (request?: ZoneRequest) => MacroResponse;
  loadStory: () => StoryResponse;
  liveChannel: () => LiveResponse;
  loadSettings: (request: { askAdmin: boolean }) => SettingsResponse;
  saveSettings: (request: SettingsRequest) => SettingsResponse;
  loadWelcome: () => WelcomeResponse;
  createSamplePage: (request: SampleRequest) => SampleResponse;
  createPastedPage: (request: PasteRequest) => SampleResponse;
  listSections: () => SectionsResponse;
  sentenceSections: () => SentenceSectionsResponse;
  pageBlocks: () => PageBlocksResponse;
  openFromStory: () => OpenRequestResponse;
  openedThreat: () => OpenThreatResponse;
  modelSection: (request: SectionRequest) => MacroResponse;
  checkChangedParts: () => MacroResponse;
  recordReview: (request?: ZoneRequest) => MacroResponse;
  graphQuery: () => GraphQueryResponse;
};

/** The persisted Teamwork Graph query to run for the page. */
export interface GraphQueryResponse {
  ok: true;
  key: string | null;
  pageAri: string | null;
}
