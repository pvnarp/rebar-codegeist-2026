import eventPipeline from "../../docs/evidence/sample-event-pipeline.adf.json";
import fileSharing from "../../docs/evidence/sample-file-sharing.adf.json";
import kep277 from "../../docs/evidence/sample-kep-277.adf.json";
import sso from "../../docs/evidence/sample-sso.adf.json";
import rebar from "../../samples/rebar.adf.json";
import refunds from "../../samples/refunds-service.adf.json";
import {
  JiraError,
  checkProject,
  listProjects,
  storyIssueType,
} from "../jira/issues";
import type { AdfNode } from "../page/adf-text";
import {
  ConfluenceError,
  createPage,
  listSpaces,
  rebarMacro,
  textToDoc,
  withTopNode,
} from "../page/sample-page";
import { lastStoryProject, saveTarget } from "../store/jira";
import { loadSettings } from "../store/settings";
import { PROJECT_KEY } from "./jira-target";
import { MAX_PASTE, MAX_TITLE } from "./limits";
import type {
  ProjectChoice,
  SampleChoice,
  SampleResponse,
  WelcomeResponse,
} from "./types";

/** The part of the Forge resolver context the welcome reads. */
export interface WelcomeContext {
  accountId?: unknown;
}

interface Sample extends SampleChoice {
  doc: AdfNode;
}

/** The refunds sample's title, the one the demo uses. */
export const SAMPLE_TITLE = "Rebar sample: Refunds service design";

/**
 * The sample design pages, in the order the welcome lists them. Titles
 * start alike so they sort together; Confluence refuses a second page of
 * the same title in a space.
 */
export const SAMPLES: readonly Sample[] = [
  {
    id: "refunds",
    tag: "Start here",
    expected: { critical: 0, high: 6, medium: 4, low: 1 },
    title: SAMPLE_TITLE,
    summary:
      "A refunds service with clear flaws, such as agents approving their own refunds.",
    top: [
      {
        title: "Approval limit dodged by splitting a refund",
        severity: "High",
        cite: "Refunds over $200 wait for approval.",
      },
      {
        title: "People can approve their own requests",
        severity: "High",
        cite: "Any support agent can approve a pending refund from the admin screen, including one they created.",
      },
      {
        title: "Amount sent by the client is trusted",
        severity: "High",
        cite: "The customer picks an order and an amount on the order page, and the website or app calls POST /refunds with the order ID and the refund amount.",
      },
    ],
    doc: refunds,
  },
  {
    id: "rebar",
    tag: "Rebar itself",
    expected: { critical: 0, high: 0, medium: 5, low: 3 },
    title: "Rebar sample: Rebar's own design",
    summary:
      "Rebar itself: a Forge app that reads design pages and writes Jira stories.",
    top: [
      {
        title: "Page text can steer the AI pass",
        severity: "Medium",
        cite: "The AI pass sends the numbered sentences to the Forge LLM API inside a marked data block, and asks for threats in a strict schema.",
      },
      {
        title: "Every reader sees the open weaknesses",
        severity: "Medium",
        cite: "Anyone who can read the page sees the threats in the macro.",
      },
      {
        title: "One editor can dismiss a real threat alone",
        severity: "Medium",
        cite: "Only people who can edit the page can accept, dismiss or reopen a threat, and Rebar checks edit access on every action.",
      },
    ],
    doc: rebar,
  },
  {
    id: "sso",
    tag: "Sign-in",
    expected: { critical: 0, high: 5, medium: 3, low: 0 },
    title: "Rebar sample: Dockyard single sign-on",
    summary: "Moving an internal deploy console to company single sign-on.",
    top: [
      {
        title: "First sign-in links accounts on an unverified email",
        severity: "High",
        cite: "On first SSO sign-in, dockyard-web links the identity to an existing local account whenever the email claim matches, without checking that the provider has verified the email.",
      },
      {
        title: "Sessions outlive a disabled user",
        severity: "High",
        cite: "A session lasts 30 days and is not ended when the user is disabled at the identity provider.",
      },
      {
        title: "Self-made directory groups grant roles",
        severity: "High",
        cite: "Roles come from the groups claim, and any group whose name starts with dockyard- is accepted, including groups that engineers can create themselves in the directory.",
      },
    ],
    doc: sso,
  },
  {
    id: "file-sharing",
    tag: "File sharing",
    expected: { critical: 1, high: 6, medium: 0, low: 1 },
    title: "Rebar sample: Satchel file sharing",
    summary: "A customer portal service that shares uploaded files by link.",
    top: [
      {
        title: "Link tokens can be guessed",
        severity: "Critical",
        cite: "A link token is the file's numeric ID encoded in base 36, so links stay short enough to read out over the phone.",
      },
      {
        title: "Files are served before they are scanned",
        severity: "High",
        cite: "Files can be downloaded as soon as the upload finishes, and the scan verdict arrives a few minutes later.",
      },
      {
        title:
          "Preview converter runs untrusted files beside the API with its credentials",
        severity: "High",
        cite: "The preview worker converts office documents and PDFs with a headless converter, and it runs on the API hosts with the API's storage credentials.",
      },
    ],
    doc: fileSharing,
  },
  {
    id: "event-pipeline",
    tag: "Messy notes",
    expected: { critical: 1, high: 4, medium: 3, low: 0 },
    title: "Rebar sample: Event pipeline notes",
    summary: "Rough work-in-progress notes, to see Rebar on a messy page.",
    top: [
      {
        title: "SQL built from event fields",
        severity: "Critical",
        cite: "The loader builds its insert statements by pasting event fields straight into the SQL string.",
      },
      {
        title:
          "One broker user for every service, with read and write on all topics",
        severity: "High",
        cite: "Every service uses the same broker user, and that user can read and write all topics.",
      },
      {
        title: "Production broker password in a wiki, used from laptops",
        severity: "High",
        cite: "Replays are run by hand with replay.sh from a laptop, using the production broker password from the team wiki.",
      },
    ],
    doc: eventPipeline,
  },
  {
    id: "kep-277",
    tag: "Real world",
    expected: { critical: 0, high: 2, medium: 3, low: 1 },
    title: "Rebar sample: Kubernetes ephemeral containers (KEP-277)",
    summary:
      "A real Kubernetes design: debug containers added to running pods.",
    top: [
      {
        title:
          "Admission plugins that skip /ephemeralcontainers let users bypass policy",
        severity: "High",
        cite: "Admission plugins must be updated to guard /ephemeralcontainers.",
      },
      {
        title: "A custom security context lets an ephemeral container escalate",
        severity: "High",
        cite: "This is now explicitly allowed.",
      },
      {
        title: "Everything is allowed in a default install",
        severity: "Medium",
        cite: "This means that all ephemeral container features will be allowed in a default Kubernetes install.",
      },
    ],
    doc: kep277,
  },
];

const NO_ACCOUNT = "Rebar needs you to be signed in to Confluence.";
const BAD_SPACE = "Pick the space to put the page in.";
const BAD_SAMPLE = "Pick one of the sample pages.";
const BAD_PROJECT =
  "Pick a Jira project from the list, or No Jira project yet.";
const NO_TITLE = "Give the page a title.";
const LONG_TITLE = `Keep the title under ${String(MAX_TITLE)} characters.`;
const NO_TEXT = "Paste the text of your design first.";
const LONG_TEXT = `That's more than ${MAX_PASTE.toLocaleString("en-US")} characters. Paste a shorter part of the design.`;

/**
 * What the welcome screen needs: the spaces and Jira projects the user
 * can see, the samples, and the site settings to start the form from.
 *
 * @param context The Forge resolver context.
 * @returns The choices and settings, or a message.
 */
export async function loadWelcome(
  context: WelcomeContext,
): Promise<WelcomeResponse> {
  if (typeof context.accountId !== "string" || context.accountId === "") {
    return { ok: false, message: NO_ACCOUNT };
  }
  try {
    const [spaces, { projects, projectTrouble }, settings, recentProjectKey] =
      await Promise.all([
        listSpaces(context.accountId),
        projectChoices(),
        loadSettings(),
        lastStoryProject().catch((error: unknown) => {
          // Only a default; the welcome works without it.
          console.error("Reading the last story project failed", error);
          return null;
        }),
      ]);
    const samples = SAMPLES.map(sampleChoice);
    return {
      ok: true,
      spaces,
      projects,
      projectTrouble,
      samples,
      settings,
      recentProjectKey,
    };
  } catch (error) {
    if (error instanceof ConfluenceError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
}

/** A sample as the welcome gets it: everything but the page itself. */
export function sampleChoice(sample: Sample): SampleChoice {
  const { id, title, summary, tag, expected, top } = sample;
  return { id, title, summary, tag, expected, top };
}

/**
 * The Jira projects to offer, or why there are none: Jira's refusal is
 * shown in place of the list, so it doesn't read as "no projects".
 */
async function projectChoices(): Promise<{
  projects: ProjectChoice[];
  projectTrouble: string | null;
}> {
  try {
    return { projects: await listProjects(), projectTrouble: null };
  } catch (error) {
    if (error instanceof JiraError) {
      return { projects: [], projectTrouble: error.message };
    }
    throw error;
  }
}

/**
 * Creates one of the sample design pages in a space, as the user, with
 * the Rebar macro at the top. With a Jira project, its stories go there;
 * without one, story creation asks for a project later.
 *
 * @param context The Forge resolver context.
 * @param payload The request from the welcome screen, not yet checked.
 * @param now The time of the change.
 * @returns The new page's web address, or a message.
 */
export function createSamplePage(
  context: WelcomeContext,
  payload: unknown,
  now: Date = new Date(),
  startDraft: StartDraft = noDraft,
): Promise<SampleResponse> {
  const { sampleId } = fields(payload);
  const sample = SAMPLES.find(({ id }) => id === sampleId);
  if (sample === undefined) {
    return Promise.resolve({ ok: false, message: BAD_SAMPLE });
  }
  return createWelcomePage(
    context,
    payload,
    sample.title,
    sample.doc,
    now,
    startDraft,
  );
}

/**
 * Creates a page from design text the user pasted, one paragraph per
 * block between blank lines, then treats it like a sample page.
 *
 * @param context The Forge resolver context.
 * @param payload The request from the welcome screen, not yet checked.
 * @param now The time of the change.
 * @returns The new page's web address, or a message.
 */
export function createPastedPage(
  context: WelcomeContext,
  payload: unknown,
  now: Date = new Date(),
  startDraft: StartDraft = noDraft,
): Promise<SampleResponse> {
  const { title, text } = fields(payload);
  const name = typeof title === "string" ? title.trim() : "";
  const body = typeof text === "string" ? text : "";
  const refused =
    name === ""
      ? NO_TITLE
      : name.length > MAX_TITLE
        ? LONG_TITLE
        : body.length > MAX_PASTE
          ? LONG_TEXT
          : null;
  if (refused !== null) {
    return Promise.resolve({ ok: false, message: refused });
  }
  const doc = textToDoc(body);
  if ((doc.content ?? []).length === 0) {
    return Promise.resolve({ ok: false, message: NO_TEXT });
  }
  return createWelcomePage(context, payload, name, doc, now, startDraft);
}

function fields(payload: unknown): Record<string, unknown> {
  return typeof payload === "object" && payload !== null
    ? (payload as Record<string, unknown>)
    : {};
}

/**
 * Whether a new page's first draft started: true with its AI pass
 * drafting, "rules" with only the rule pack's threats because no AI pass
 * was queued, false when it didn't start.
 */
export type FirstDraft = boolean | "rules";

/**
 * Starts a new page's first draft as the person and says whether it
 * started. The resolver passes the macro's own Draft path in; without
 * it, nothing is drafted.
 */
export type StartDraft = (
  pageId: string,
  accountId: string,
  now: Date,
) => Promise<FirstDraft>;

const noDraft: StartDraft = () => Promise.resolve(false);

/**
 * Checks the space and the optional Jira project, then creates the page
 * with the Rebar macro at the top and starts its draft. The project is
 * checked first, so a bad key never leaves a half-set-up page.
 */
async function createWelcomePage(
  context: WelcomeContext,
  payload: unknown,
  title: string,
  doc: AdfNode,
  now: Date,
  startDraft: StartDraft,
): Promise<SampleResponse> {
  const { accountId } = context;
  if (typeof accountId !== "string" || accountId === "") {
    return { ok: false, message: NO_ACCOUNT };
  }
  const { spaceId, projectKey } = fields(payload);
  if (typeof spaceId !== "string" || !/^\d{1,20}$/.test(spaceId)) {
    return { ok: false, message: BAD_SPACE };
  }
  if (projectKey !== undefined && typeof projectKey !== "string") {
    return { ok: false, message: BAD_PROJECT };
  }
  const project = (projectKey ?? "").trim().toUpperCase();
  if (project !== "" && !PROJECT_KEY.test(project)) {
    return { ok: false, message: BAD_PROJECT };
  }
  try {
    if (project !== "") {
      await checkProject(project);
      await storyIssueType(project);
    }
    const macro = rebarMacro();
    const page =
      macro === null
        ? await createPage(spaceId, title, doc)
        : await createPage(spaceId, title, withTopNode(doc, macro), doc);
    if (project !== "") {
      await saveTarget(
        page.id,
        { projectKey: project, epicKey: null },
        accountId,
        now,
      );
    }
    const started = await startDraft(page.id, accountId, now);
    return {
      ok: true,
      pageUrl: page.url,
      macro: macro !== null && page.fellBack !== true,
      drafted: started !== false,
      ...(started === "rules" ? { aiSkipped: true as const } : {}),
    };
  } catch (error) {
    if (error instanceof JiraError || error instanceof ConfluenceError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
}
