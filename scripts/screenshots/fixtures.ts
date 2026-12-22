// Made-up resolver answers for the screenshot harness (shoot.ts). Nothing
// here talks to Atlassian: the macro's threats come from the offline rule
// pack run over the refunds sample, as a first draft would.
import refunds from "../../samples/refunds-service.adf.json";
import type { SavedSystemModel } from "../../src/extract/model";
import type {
  AiPass,
  Severity,
  Stride,
  ReviewedThreat,
  SettingsResponse,
  StoryResponse,
  WelcomeResponse,
  MacroResponse,
} from "../../src/api/types";
import { adfToBlocks } from "../../src/page/adf-text";
import { pageBlocks } from "../../src/page/page-blocks";
import { pageSections } from "../../src/page/sections";
import { toSentences } from "../../src/page/sentences";
import { applyRules } from "../../src/draft/rule-pack";
import { SAMPLES, sampleChoice } from "../../src/api/welcome";
import {
  EP_ADF,
  EP_MODEL,
  EP_MODEL_LONG_LABEL,
  EP_MODEL_TWO_WAY,
  EP_SENTENCES,
  EP_THREATS,
} from "./event-pipeline";

/** One screen to render: which bundle, which module, and its answers. */
export interface Scenario {
  name: string;
  bundle: "map" | "welcome";
  moduleKey: string;
  /** The `extension.modal` context, for the full-screen review. */
  modal?: { view: string; threatId?: string; focus?: string };
  /** Selectors to click, in order, before the shot; a miss is skipped. */
  click?: string[];
  /** After the clicks: focus this selector, then press these keys; a
   * miss is skipped. `keepScroll` leaves the page where the pick put it.
   * `keyboard` presses Shift first, so the focus counts as the keyboard's. */
  keys?: {
    focus: string;
    press: string[];
    keepScroll?: boolean;
    keyboard?: boolean;
  };
  /** After the keys: real mouse presses on this element's vertical
   * scrollbar, then on its own left padding (not a child), in a Chromium
   * that draws scrollbars; each one's result is logged. */
  pressInside?: string;
  /** Atlassian's light or dark tokens; none for the CSS fallbacks. */
  theme?: "light" | "dark";
  /** Resolver answers by function key; "pending" never answers. */
  responses: Record<string, unknown>;
  width: number;
  height: number;
}

const settings = {
  projectKey: null,
  issueType: null,
  minSeverity: "Medium",
  showDismissed: false,
} as const;

const spaces = [
  { id: "65537", key: "ENG", name: "Engineering" },
  { id: "65538", key: "PAY", name: "Payments" },
  {
    id: "65539",
    key: "~5b10ac8d82e05b22cc7d4ef5",
    name: "Alex Rivera",
    personal: true,
  },
];

const samples = SAMPLES.map(sampleChoice);

const welcome = (
  projects: { key: string; name: string }[],
  projectTrouble: string | null = null,
): WelcomeResponse =>
  ({
    ok: true,
    spaces,
    projects,
    projectTrouble,
    samples,
    settings,
  }) as WelcomeResponse;

const sentences = toSentences(adfToBlocks(refunds));
const text = new Map(sentences.map(({ sid, text: t }) => [sid, t]));

const threats: ReviewedThreat[] = applyRules(sentences).map((threat, i) => ({
  ...threat,
  quotes: threat.source.map((sid) => text.get(sid) ?? ""),
  review:
    i === 0
      ? {
          status: "accepted",
          dismissReason: null,
          reviewedBy: "5b10ac8d82e05b22cc7d4ef5",
          reviewedAt: "2026-12-09T15:00:00Z",
        }
      : {
          status: "draft",
          dismissReason: null,
          reviewedBy: null,
          reviewedAt: null,
        },
  current: true,
  story: null,
  bodyHash: "0".repeat(64),
}));

const macro: MacroResponse = {
  ok: true,
  state: {
    draft: {
      pageTitle: "Refunds service design",
      pageVersion: 3,
      threats,
      notes: [],
    },
    sentences,
    ai: null,
    model: null,
    secondLook: null,
    jira: null,
    canEdit: true,
  },
};

const settingsPage: SettingsResponse = { ok: true, settings, canChange: true };

const story: StoryResponse = threats[0]
  ? {
      ok: true,
      origin: {
        threat: threats[0],
        pageTitle: "Refunds service design",
        pageUrl: "https://example.atlassian.net/wiki/spaces/ENG/pages/1",
        model: null,
      },
    }
  : { ok: false, message: "No threat in the fixture" };

const projects = [
  { key: "PAY", name: "Payments" },
  { key: "SBX", name: "Sandbox" },
  { key: "SEC", name: "Security" },
];

// The redesign's fixtures: the refunds page after a full draft, with a
// map and an AI pass, and the same page while the AI pass runs.

const draftReview = {
  status: "draft",
  dismissReason: null,
  reviewedBy: null,
  reviewedAt: null,
} as const;

/** Rule-pack threats as the AI pass ties them to the map's parts. */
const TIED: Record<string, string> = {
  "Inbound callback": "Refunds API",
  "Public endpoint": "Refunds API",
  "Client request": "Website and app",
  "Data store": "Refunds database",
  "Admin screen": "Admin screen",
};

const aiThreat = (
  n: number,
  severity: Severity,
  stride: Stride,
  part: string,
  title: string,
  sid: string,
): ReviewedThreat => ({
  id: `ai-${String(n)}`,
  part,
  stride,
  title,
  attackStory: [
    "An attacker finds the weak spot.",
    "They use it to move money or read data they shouldn't.",
  ],
  likelihood: {
    level: "medium",
    why: "The weak spot is reachable from the internet.",
  },
  impact: {
    level: "high",
    why: "Money leaves the company or card data leaks.",
  },
  severity,
  source: [sid],
  mitigation: "Check it on the server and log every decision.",
  acceptanceCriteria: [
    "A request that breaks the rule is refused with 403.",
    "Every refusal is logged with the agent or customer id.",
  ],
  origin: "ai",
  quotes: [text.get(sid) ?? ""],
  review: draftReview,
  current: true,
  story: null,
  bodyHash: "1".repeat(64),
});

const AI_THREATS: ReviewedThreat[] = [
  aiThreat(
    1,
    "Critical",
    "E",
    "Refund worker",
    "Worker refunds any amount the job names",
    "s22",
  ),
  aiThreat(
    2,
    "High",
    "T",
    "Refund queue",
    "Jobs on the refund queue can be forged",
    "s21",
  ),
  aiThreat(
    3,
    "Medium",
    "R",
    "Refund worker",
    "Callback result isn't tied to the request",
    "s24",
  ),
  aiThreat(
    4,
    "Medium",
    "I",
    "Customer email",
    "Refund email leaks the order amount",
    "s25",
  ),
  aiThreat(
    5,
    "Medium",
    "D",
    "Refunds API",
    "Refund requests can flood the queue",
    "s21",
  ),
  aiThreat(
    6,
    "Medium",
    "S",
    "Admin screen",
    "Shared agent logins hide who refunded",
    "s26",
  ),
  aiThreat(
    7,
    "Medium",
    "I",
    "Refunds database",
    "Seven-year records hold card data",
    "s32",
  ),
  aiThreat(
    8,
    "Medium",
    "T",
    "Refunds database",
    "Status can be changed without a trail",
    "s29",
  ),
  aiThreat(
    9,
    "Low",
    "R",
    "Admin screen",
    "No reason is kept for a refund",
    "s26",
  ),
  aiThreat(10, "Low", "I", "Refunds API", "Errors name the order owner", "s20"),
  aiThreat(
    11,
    "Low",
    "D",
    "Payment provider",
    "Provider outage stalls every refund",
    "s15",
  ),
];

const doneThreats: ReviewedThreat[] = [
  ...threats.map((threat) => ({
    ...threat,
    part: TIED[threat.part] ?? threat.part,
  })),
  ...AI_THREATS,
];

const component = (
  id: string,
  name: string,
  kind: "external" | "process" | "store",
  boundary: string | null,
): SavedSystemModel["model"]["components"][number] => ({
  id,
  name,
  kind,
  boundary,
  source: ["s13"],
});

const flow = (
  id: string,
  from: string,
  to: string,
  data: string,
  crossesBoundary: boolean,
): SavedSystemModel["model"]["flows"][number] => ({
  id,
  from,
  to,
  data,
  crossesBoundary,
  source: ["s18"],
});

const refundsModel: SavedSystemModel = {
  status: "ready",
  textHash: "a".repeat(64),
  message: null,
  model: {
    boundaries: [
      { id: "b1", name: "Internet", source: ["s19"] },
      { id: "b2", name: "Acme cloud", source: ["s21"] },
    ],
    components: [
      component("c1", "Customer", "external", "b1"),
      component("c2", "Website and app", "process", "b1"),
      component("c3", "Refunds API", "process", "b2"),
      component("c4", "Refund queue", "store", "b2"),
      component("c5", "Refund worker", "process", "b2"),
      component("c6", "Refunds database", "store", "b2"),
      component("c7", "Admin screen", "process", "b2"),
      component("c8", "Payment provider", "external", null),
    ],
    flows: [
      flow("f1", "c1", "c2", "Refund request", false),
      flow("f2", "c2", "c3", "Order ID and amount", true),
      flow("f3", "c3", "c4", "Refund job", false),
      flow("f4", "c4", "c5", "Refund job", false),
      flow("f5", "c5", "c8", "Refund call", true),
      flow("f6", "c8", "c3", "Callback", true),
      flow("f7", "c3", "c6", "Refund row", false),
      flow("f8", "c7", "c6", "Approval", false),
    ],
    assumptions: [
      { text: "The payment provider signs its callbacks.", source: ["s23"] },
      {
        text: "Only support agents can reach the admin screen.",
        source: ["s17"],
      },
      {
        text: "The refund queue is not reachable from the internet.",
        source: ["s21"],
      },
      { text: "Agents sign in with company single sign-on.", source: ["s9"] },
      {
        text: "Card details are encrypted in the refunds database.",
        source: ["s31"],
      },
      {
        text: "The website checks the order total before it calls the API.",
        source: ["s18"],
      },
    ],
  },
};

const donePass: AiPass = {
  status: "done",
  threatCount: AI_THREATS.length,
  message:
    "Rebar's checks left out 3 AI drafts, such as a wrong quote, a repeat or one over the limit. Only the ones that passed are shown.",
  startedAt: "2026-12-09T15:00:00Z",
  dropped: 3,
  runsLeft: 19,
};

const doneMacro: MacroResponse = {
  ok: true,
  state: {
    draft: {
      pageTitle: "Refunds service design",
      pageVersion: 3,
      threats: doneThreats,
      notes: [],
    },
    sentences,
    ai: donePass,
    model: refundsModel,
    secondLook: null,
    jira: { projectKey: "RD", epicKey: null },
    canEdit: true,
  },
};

const draftingMacro: MacroResponse = {
  ok: true,
  state: {
    draft: {
      pageTitle: "Refunds service design",
      pageVersion: 3,
      threats: threats.map((threat) => ({ ...threat, review: draftReview })),
      notes: [],
    },
    sentences,
    ai: {
      status: "running",
      threatCount: 0,
      message: null,
      startedAt: new Date(Date.now() - 42_000).toISOString(),
      runsLeft: 19,
    },
    model: { ...refundsModel, model: { ...refundsModel.model } },
    secondLook: null,
    jira: null,
    canEdit: true,
  },
};

/** The welcome with a Rebar project the site last used for stories. */
const redesignProjects = [
  { key: "PAY", name: "Payments" },
  { key: "RD", name: "Rebar demo" },
  { key: "SEC", name: "Security" },
];

/** The redesign's screens, in light and dark at real widths. */
const REDESIGN: Scenario[] = (["light", "dark"] as const).flatMap((theme) => [
  ...([760, 375] as const).flatMap((width) => [
    {
      name: `redesign-card-drafting-${theme}-${String(width)}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      theme,
      responses: { loadDraft: draftingMacro, loadSettings: settingsPage },
      width,
      height: 400,
    },
    {
      name: `redesign-card-done-${theme}-${String(width)}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      theme,
      responses: { loadDraft: doneMacro, loadSettings: settingsPage },
      width,
      height: 400,
    },
  ]),
  ...(
    [
      [1440, 900],
      [1024, 768],
    ] as const
  ).flatMap(([width, height]) => [
    {
      name: `redesign-modal-list-${theme}-${String(width)}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      modal: { view: "review" },
      theme,
      responses: { loadDraft: doneMacro, loadSettings: settingsPage },
      width,
      height,
    },
    {
      name: `redesign-modal-detail-${theme}-${String(width)}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      modal: { view: "review", threatId: "ai-1" },
      theme,
      click: ["details summary"],
      responses: { loadDraft: doneMacro, loadSettings: settingsPage },
      width,
      height,
    },
    {
      name: `redesign-modal-map-${theme}-${String(width)}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      modal: { view: "review", threatId: "ai-4", focus: "map" },
      theme,
      click: ['button[aria-label="Zoom in"]'],
      responses: { loadDraft: doneMacro, loadSettings: settingsPage },
      width,
      height,
    },
  ]),
  ...([1440, 375] as const).map((width) => ({
    name: `redesign-welcome-${theme}-${String(width)}`,
    bundle: "welcome" as const,
    moduleKey: "rebar-welcome",
    theme,
    responses: {
      loadWelcome: {
        ...welcome(redesignProjects),
        recentProjectKey: "RD",
      },
    },
    width,
    height: 900,
  })),
]);

/** The live-review fixes: paste tab, summary card and review, both themes. */
const LIVE_FIX: Scenario[] = (["light", "dark"] as const).flatMap((theme) => [
  {
    name: `live-fix-welcome-paste-${theme}`,
    bundle: "welcome" as const,
    moduleKey: "rebar-welcome",
    theme,
    click: ["#tab-paste"],
    responses: {
      loadWelcome: { ...welcome(redesignProjects), recentProjectKey: "RD" },
    },
    width: 1440,
    height: 900,
  },
  {
    name: `live-fix-card-${theme}`,
    bundle: "map" as const,
    moduleKey: "rebar-threat-model",
    theme,
    responses: { loadDraft: doneMacro, loadSettings: settingsPage },
    width: 760,
    height: 400,
  },
  {
    name: `live-fix-review-${theme}`,
    bundle: "map" as const,
    moduleKey: "rebar-threat-model",
    modal: { view: "review", threatId: "ai-1" },
    theme,
    responses: { loadDraft: doneMacro, loadSettings: settingsPage },
    width: 1440,
    height: 900,
  },
]);

/**
 * The card while a second look compares the edited page, and
 * after one failed, in both themes at 1440 and 500 wide.
 */
const LOOK_945: Scenario[] = (["light", "dark"] as const).flatMap((theme) =>
  ([1440, 500] as const).flatMap((width) =>
    (
      [
        ["comparing", { status: "comparing" }],
        [
          "failed",
          {
            status: "failed",
            message:
              "Rebar couldn't compare the edited page with its threat model. Redraft open threats to see the new one.",
          },
        ],
      ] as const
    ).map(([name, secondLookStatus]) => ({
      name: `iac-945-card-${name}-${theme}-${String(width)}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      theme,
      responses: {
        loadDraft: {
          ...doneMacro,
          state: { ...doneMacro.state, secondLookStatus },
        },
        loadSettings: settingsPage,
      },
      width,
      height: width === 500 ? 760 : 520,
    })),
  ),
);

/** The done macro with its first `count` threats accepted, each with a story. */
const withStories = (count: number): Extract<MacroResponse, { ok: true }> => {
  if (doneMacro.state.draft === null) {
    throw new Error("The done macro has no draft.");
  }
  const { state } = doneMacro;
  const draft = doneMacro.state.draft;
  return {
    ok: true,
    state: {
      ...state,
      draft: {
        ...draft,
        threats: draft.threats.map((threat, i) =>
          i < count
            ? {
                ...threat,
                review: {
                  status: "accepted",
                  dismissReason: null,
                  reviewedBy: "5b10ac8d82e05b22cc7d4ef5",
                  reviewedAt: "2026-12-09T15:00:00Z",
                },
                story: {
                  id: `1000${String(i + 1)}`,
                  key: `RD-${String(i + 1)}`,
                  status: "new",
                  statusName: "To Do",
                },
              }
            : threat,
        ),
      },
    },
  };
};

/** What Create stories answers after making `count` stories. */
const created = (count: number, notice: string): MacroResponse => ({
  ...withStories(count),
  notice,
  created: Array.from({ length: count }, (_, i) => ({
    id: `1000${String(i + 1)}`,
    key: `RD-${String(i + 1)}`,
  })),
});

/** Story keys as links: the Create stories notice and the review. */
const STORY_LINKS: Scenario[] = (["light", "dark"] as const).flatMap(
  (theme) => [
    {
      name: `story-links-banner-1-${theme}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      theme,
      click: ['button:has-text("Create")'],
      responses: {
        loadDraft: doneMacro,
        loadSettings: settingsPage,
        createStories: created(1, "Created 1 story: RD-1."),
      },
      width: 760,
      height: 400,
    },
    {
      name: `story-links-banner-5-${theme}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      theme,
      click: ['button:has-text("Create")'],
      responses: {
        loadDraft: doneMacro,
        loadSettings: settingsPage,
        createStories: created(
          5,
          "Created 5 stories: RD-1, RD-2, RD-3 and 2 others.",
        ),
      },
      width: 760,
      height: 400,
    },
    {
      name: `story-links-review-${theme}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      modal: { view: "review", threatId: doneThreats[0]?.id ?? "" },
      theme,
      responses: { loadDraft: withStories(1), loadSettings: settingsPage },
      width: 1440,
      height: 900,
    },
  ],
);

/**
 * The Jira story panel for a threat accepted at 11:30 PM in Chicago on
 * Dec 9 (Dec 10 in UTC), with the page's map, light and dark. The fake
 * context's zone is America/Chicago.
 */
const RD2_PANEL: Scenario[] = doneThreats.slice(0, 1).flatMap((first) =>
  (["light", "dark"] as const).map((theme) => ({
    name: `rd2-jira-panel-${theme}`,
    bundle: "map" as const,
    moduleKey: "rebar-story",
    theme,
    responses: {
      loadStory: {
        ok: true,
        origin: {
          threat: {
            ...first,
            review: {
              status: "accepted",
              dismissReason: null,
              reviewedBy: "acct-1",
              reviewedAt: "2026-12-10T05:30:00.000Z",
            },
          },
          pageTitle: "Refunds service design",
          pageUrl: "https://example.atlassian.net/wiki/spaces/ENG/pages/1",
          model: refundsModel,
        },
      } satisfies StoryResponse,
    },
    width: 420,
    height: 900,
  })),
);

/**
 * The logo where it shows: the welcome header (and Rebar's own sample
 * card), the byline popup's header and the Jira story panel's header,
 * light and dark.
 */
const LOGO: Scenario[] = (["light", "dark"] as const).flatMap((theme) => [
  {
    name: `logo-welcome-${theme}`,
    bundle: "welcome" as const,
    moduleKey: "rebar-welcome",
    theme,
    responses: { loadWelcome: welcome(projects) },
    width: 1100,
    height: 400,
  },
  {
    name: `logo-byline-${theme}`,
    bundle: "map" as const,
    moduleKey: "rebar-byline",
    theme,
    responses: { loadDraft: macro, loadSettings: settingsPage },
    width: 480,
    height: 300,
  },
  ...RD2_PANEL.filter((panel) => panel.theme === theme).map((panel) => ({
    ...panel,
    name: `logo-jira-panel-${theme}`,
    height: 300,
  })),
]);

/** The page's sections by sentence id, as sentenceSections answers. */
const sectionsResponse = {
  ok: true,
  sections: pageSections(refunds).map(({ heading, from, to }) => ({
    heading,
    from,
    to,
  })),
};

/** A macro answer with its draft saved `minutes` ago and a change of state. */
const stamped = (
  response: MacroResponse,
  minutes: number,
  change: Partial<Extract<MacroResponse, { ok: true }>["state"]> = {},
): MacroResponse => {
  if (!response.ok || response.state.draft === null) {
    throw new Error("The macro answer has no draft.");
  }
  return {
    ...response,
    state: {
      ...response.state,
      ...change,
      draft: {
        ...response.state.draft,
        draftedAt: new Date(Date.now() - minutes * 60_000).toISOString(),
        ...change.draft,
      },
    },
  };
};

/** The rule pack's threats with the AI pass skipped: no model, no AI. */
const noAiMacro = stamped(doneMacro, 3, {
  draft: {
    pageTitle: "Refunds service design",
    pageVersion: 3,
    threats: threats.map((threat) => ({ ...threat, review: draftReview })),
    notes: [],
  },
  ai: {
    status: "failed",
    threatCount: 0,
    message:
      "AI pass skipped: the model didn't answer in time. The rule pack's threats are below.",
    startedAt: "2026-12-09T15:00:00Z",
    runsLeft: 18,
  },
  model: null,
});

/** The bold scorecard in each state, light and dark, at real widths. */
const BOLD_CARD: Scenario[] = (["light", "dark"] as const).flatMap((theme) => [
  ...(
    [
      ["normal", stamped(withStories(3), 12)],
      ["drafting", stamped(draftingMacro, 0)],
      ["all-reviewed", stamped(withStories(doneThreats.length), 40)],
      ["no-ai", noAiMacro],
      ["reader", stamped(withStories(3), 12, { canEdit: false })],
    ] as const
  ).map(([state, loadDraft]) => ({
    name: `bold-card-${state}-${theme}-1100`,
    bundle: "map" as const,
    moduleKey: "rebar-threat-model",
    theme,
    responses: {
      loadDraft,
      loadSettings: settingsPage,
      sentenceSections: sectionsResponse,
    },
    width: 1100,
    height: 420,
  })),
  {
    name: `bold-card-normal-${theme}-375`,
    bundle: "map" as const,
    moduleKey: "rebar-threat-model",
    theme,
    responses: {
      loadDraft: stamped(withStories(3), 12),
      loadSettings: settingsPage,
      sentenceSections: sectionsResponse,
    },
    width: 375,
    height: 700,
  },
  ...RD2_PANEL.filter((panel) => panel.theme === theme).map((panel) => ({
    ...panel,
    name: `bold-jira-panel-${theme}`,
    height: 500,
  })),
]);

/**
 * The card's redraft button, and the one-line confirm it opens, light and
 * dark at 1440 and 500 wide. Three threats accepted with stories.
 */
const REDRAFT: Scenario[] = (["light", "dark"] as const).flatMap((theme) =>
  ([1440, 500] as const).flatMap((width) =>
    (
      [
        ["card", []],
        ["confirm", ['button:has-text("Redraft open threats")']],
      ] as const
    ).map(([state, click]) => ({
      name: `redraft-${state}-${theme}-${String(width)}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      theme,
      click: [...click],
      responses: {
        loadDraft: stamped(withStories(3), 12),
        loadSettings: settingsPage,
        sentenceSections: sectionsResponse,
        redraftPreview: { ok: true, preview: { ai: "runs", runsLeft: 4 } },
      },
      width,
      height: width === 500 ? 760 : 460,
    })),
  ),
);

/**
 * The redraft confirm on a page that fails the design check, light and
 * dark at 1440 and 500 wide: no AI run, threats left as they are.
 */
const REDRAFT_NOT_DESIGN: Scenario[] = (["light", "dark"] as const).flatMap(
  (theme) =>
    ([1440, 500] as const).map((width) => ({
      name: `redraft-not-design-${theme}-${String(width)}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      theme,
      click: ['button:has-text("Redraft open threats")'],
      responses: {
        loadDraft: stamped(withStories(3), 12),
        loadSettings: settingsPage,
        sentenceSections: sectionsResponse,
        redraftPreview: {
          ok: true,
          preview: { ai: "not-design", runsLeft: 4 },
        },
      },
      width,
      height: width === 500 ? 760 : 460,
    })),
);

/** The page as blocks, as pageBlocks answers for the full-screen review. */
const blocksResponse = {
  ...sectionsResponse,
  blocks: pageBlocks(refunds),
};

/** The review's three modes, by the segmented control's data-mode. */
const REVIEW_MODES = ["page-and-map", "map-only", "page-only"] as const;

/**
 * The bold full-screen review with a threat picked, in each mode, light
 * and dark, at the modal's real size on a laptop and a small screen; and
 * the fallback of one row per sentence when the block model fails.
 */
const BOLD_REVIEW: Scenario[] = (["light", "dark"] as const).flatMap(
  (theme) => [
    ...REVIEW_MODES.flatMap((mode) =>
      (
        [
          [1440, 900],
          [1024, 768],
        ] as const
      ).map(([width, height]) => ({
        name: `bold-review-${mode}-${theme}-${String(width)}`,
        bundle: "map" as const,
        moduleKey: "rebar-threat-model",
        modal: { view: "review", threatId: "ai-3" },
        theme,
        click: [`button[data-mode="${mode}"]`],
        responses: {
          loadDraft: stamped(withStories(3), 12),
          loadSettings: settingsPage,
          sentenceSections: sectionsResponse,
          pageBlocks: blocksResponse,
        },
        width,
        height,
      })),
    ),
    {
      name: `bold-review-fallback-${theme}-1440`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      modal: { view: "review", threatId: "ai-3" },
      theme,
      responses: {
        loadDraft: stamped(withStories(3), 12),
        loadSettings: settingsPage,
        sentenceSections: sectionsResponse,
        pageBlocks: { ...blocksResponse, blocks: null },
      },
      width: 1440,
      height: 900,
    },
  ],
);

/**
 * The page just before and just after Create stories: the first five
 * threats accepted (with a story once made), two dismissed with a
 * reason, and the last one with a blank part. Story statuses vary.
 */
const storiesState = (made: boolean): MacroResponse => {
  const accepted = 5;
  const statuses = [
    ["new", "To Do"],
    ["indeterminate", "In Progress"],
    ["new", "To Do"],
    ["done", "Done"],
    ["new", "To Do"],
  ] as const;
  const last = doneThreats.length - 1;
  return stamped(doneMacro, 12, {
    draft: {
      pageTitle: "Refunds service design",
      pageVersion: 3,
      notes: [],
      threats: doneThreats.map((threat, i): ReviewedThreat => {
        const [status, statusName] = statuses[i] ?? ["new", "To Do"];
        const part = i === last ? "" : threat.part;
        if (i < accepted) {
          return {
            ...threat,
            review: {
              status: "accepted",
              dismissReason: null,
              reviewedBy: "5b10ac8d82e05b22cc7d4ef5",
              reviewedAt: "2026-12-09T15:00:00Z",
            },
            story: made
              ? {
                  id: `1000${String(i + 1)}`,
                  key: `RD-${String(i + 11)}`,
                  status,
                  statusName,
                }
              : null,
          };
        }
        if (i < accepted + 2) {
          return {
            ...threat,
            part,
            review: {
              status: "dismissed",
              dismissReason: "already_handled",
              reviewedBy: "5b10ac8d82e05b22cc7d4ef5",
              reviewedAt: "2026-12-09T15:00:00Z",
            },
          };
        }
        return { ...threat, part };
      }),
    },
  });
};

/**
 * Create stories in the full-screen review, light and dark, on a laptop
 * and a small screen: the review with a notice before, the stories map
 * after. The flag is the host's, so it isn't in the picture.
 */
const BOLD_STORIES: Scenario[] = (["light", "dark"] as const).flatMap((theme) =>
  (
    [
      [1440, 900],
      [1024, 768],
    ] as const
  ).map(([width, height]) => ({
    name: `bold-stories-map-${theme}-${String(width)}`,
    bundle: "map" as const,
    moduleKey: "rebar-threat-model",
    modal: { view: "review" },
    theme,
    click: ["button.cta"],
    responses: {
      loadDraft: storiesState(false),
      loadSettings: settingsPage,
      sentenceSections: sectionsResponse,
      pageBlocks: blocksResponse,
      createStories: {
        ...storiesState(true),
        notice: "Created 5 stories: RD-11, RD-12, RD-13 and 2 others.",
        created: [11, 12, 13, 14, 15].map((n) => ({
          id: `1000${String(n - 10)}`,
          key: `RD-${String(n)}`,
        })),
      },
    },
    width,
    height,
  })),
);

/** One Teamwork Graph result column: a node with its object data. */
const graphNode = (key: string, data: Record<string, unknown>): unknown => ({
  key,
  value: {
    __typename: "CypherQueryResultNode",
    id: JSON.stringify(data),
    data,
  },
});

/** A made-up Teamwork Graph answer: two people on the page. */
const graphFound = {
  data: {
    customQuery: {
      edges: [
        { accountId: "acct-2", name: "Sam Lee" },
        { accountId: "acct-3", name: "Priya Shah" },
      ].map((person) => ({
        node: {
          columns: [
            graphNode("person", { __typename: "AtlassianUser", ...person }),
          ],
        },
      })),
      pageInfo: { hasNextPage: false, endCursor: null },
    },
  },
};

/**
 * The review's "Page owners" section with the page owners
 * and editors, and with none (an empty list), light and dark. Page only
 * and tall, so the panel's end is in the picture.
 */
const TG_CONTEXT: Scenario[] = (["light", "dark"] as const).flatMap((theme) =>
  (
    [
      ["found", graphFound],
      ["empty", { data: { customQuery: { edges: [] } } }],
    ] as const
  ).map(([kind, graph]) => ({
    name: `tg-context-${kind}-${theme}-1440`,
    bundle: "map" as const,
    moduleKey: "rebar-threat-model",
    modal: { view: "review", threatId: "ai-3" },
    theme,
    click: ['button[data-mode="page-only"]'],
    responses: {
      loadDraft: stamped(withStories(3), 12),
      loadSettings: settingsPage,
      sentenceSections: sectionsResponse,
      pageBlocks: blocksResponse,
      graphQuery: {
        ok: true,
        key: "made-up-query-key",
        pageAri: "ari:cloud:confluence:made-up-cloud:page/1",
      },
      requestTeamworkGraph: graph,
    },
    width: 1440,
    height: 1500,
  })),
);

/**
 * Page text and quotes in the body font: the full-screen review with a
 * threat picked, and the summary card with its worst-threat quote, light
 * and dark, on a laptop and a small screen.
 */
const BODY_FONT: Scenario[] = (["light", "dark"] as const).flatMap((theme) =>
  ([1440, 500] as const).flatMap((width) => [
    {
      name: `body-font-review-${theme}-${String(width)}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      modal: { view: "review", threatId: "ai-3" },
      theme,
      click: ['button[data-mode="page-and-map"]'],
      responses: {
        loadDraft: stamped(withStories(3), 12),
        loadSettings: settingsPage,
        sentenceSections: sectionsResponse,
        pageBlocks: blocksResponse,
      },
      width,
      height: 900,
    },
    {
      name: `body-font-card-${theme}-${String(width)}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      theme,
      responses: {
        loadDraft: stamped(withStories(3), 12),
        loadSettings: settingsPage,
        sentenceSections: sectionsResponse,
      },
      width,
      height: width === 500 ? 760 : 460,
    },
  ]),
);

/**
 * The legend line above the page text in the full-screen review, light
 * and dark, on a laptop and a small screen. Badge tooltips are native
 * title tooltips, which a screenshot does not show; a test covers them.
 */
const LEGEND: Scenario[] = BODY_FONT.filter(({ name }) =>
  name.startsWith("body-font-review-"),
).map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("body-font-review-", "legend-review-"),
  // No deep link, so the page opens at its top, where the legend is.
  modal: { view: "review" },
}));

/**
 * The review with ai-4 moved onto ai-2's sentence, so that sentence has
 * three threats (ai-2, ai-5, ai-4) and shows one count badge. ai-3 is
 * picked, on the sentence right after, so its full underline sits next
 * to the faint ones. Light and dark, on a laptop and a small screen.
 */
const threeOnOne = (): MacroResponse => {
  const response = stamped(withStories(3), 12);
  if (!response.ok || response.state.draft === null) {
    throw new Error("The macro answer has no draft.");
  }
  const host = response.state.draft.threats.find(({ id }) => id === "ai-2");
  if (host === undefined) {
    throw new Error("The fixture has no ai-2.");
  }
  return {
    ...response,
    state: {
      ...response.state,
      draft: {
        ...response.state.draft,
        threats: response.state.draft.threats.map((threat) =>
          threat.id === "ai-4"
            ? { ...threat, source: host.source, quotes: host.quotes }
            : threat,
        ),
      },
    },
  };
};

const COUNT_BADGE: Scenario[] = LEGEND.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("legend-review-", "count-badge-review-"),
  modal: { view: "review", threatId: "ai-3" },
  responses: { ...scenario.responses, loadDraft: threeOnOne() },
}));

/**
 * The same review, for the edge strip's ticks. Their tooltips are native
 * SVG titles, which a screenshot does not show, so this shows the strip.
 */
const MINIMAP_TIP: Scenario[] = COUNT_BADGE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("count-badge-review-", "minimap-tip-review-"),
}));

/**
 * The same review again, for the ticks' screen reader labels (sentence id
 * and threat numbers). A label is not drawn, so this shows the strip.
 */
const MINIMAP_LABEL: Scenario[] = MINIMAP_TIP.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("minimap-tip-review-", "minimap-label-review-"),
}));

/**
 * The full-screen review on a laptop and a small screen, light and dark,
 * opened at the top of the page so the legend and the first threat's
 * detail panel both show.
 */
const NARROW_REVIEW: Scenario[] = LEGEND.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("legend-review-", "narrow-review-"),
}));

/**
 * The count-badge review again, for the underlines: the picked sentence's
 * full line against the faint ones on every other cited sentence.
 */
const FAINT_UNDERLINE: Scenario[] = COUNT_BADGE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("count-badge-review-", "faint-underline-review-"),
}));

/**
 * The count-badge review with the margin count badge clicked: before, it
 * only picks the worst threat; after, it also opens the sentence's list.
 */
const COUNT_LIST: Scenario[] = COUNT_BADGE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("count-badge-review-", "count-list-review-"),
  click: [".margin-note.count-note"],
}));

/**
 * The quiet header and toolbar: the severity bar, Show, Keys, Create and
 * More, at the top of the page. Light and dark, laptop and small screen.
 */
const QUIET_HEADER: Scenario[] = LEGEND.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("legend-review-", "quiet-header-review-"),
}));

/** The same review with the Show menu open. */
const QUIET_SHOW: Scenario[] = QUIET_HEADER.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("quiet-header-review-", "quiet-show-review-"),
  click: [...(scenario.click ?? []), "button.show-button"],
}));

/** The same review with the Keys popover open. */
const QUIET_KEYS: Scenario[] = QUIET_HEADER.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("quiet-header-review-", "quiet-keys-review-"),
  click: [...(scenario.click ?? []), "button.keys-button"],
}));

/**
 * One page column: the count-badge review (three threats on one sentence)
 * with ai-6 quoting a sentence no longer on the page, so the gutter's +N
 * badge and the "no sentence left" line both show.
 */
const quietPage = (): MacroResponse => {
  const response = threeOnOne();
  if (!response.ok || response.state.draft === null) {
    throw new Error("The macro answer has no draft.");
  }
  return {
    ...response,
    state: {
      ...response.state,
      draft: {
        ...response.state.draft,
        threats: response.state.draft.threats.map((threat) =>
          threat.id === "ai-6"
            ? {
                ...threat,
                source: ["s999"],
                quotes: ["Admins sign in with a shared password."],
              }
            : threat,
        ),
      },
    },
  };
};

const QUIET_PAGE: Scenario[] = COUNT_BADGE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("count-badge-review-", "quiet-page-review-"),
  responses: { ...scenario.responses, loadDraft: quietPage() },
}));

/** The same review with the +N badge's threat list open. */
const QUIET_PAGE_LIST: Scenario[] = QUIET_PAGE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("quiet-page-review-", "quiet-page-list-review-"),
  click: [...(scenario.click ?? []), "button.gutter-more"],
}));

/**
 * The same review with the "no sentence left" line clicked: the click
 * scrolls it into view and opens ai-6 in the panel.
 */
const QUIET_PAGE_UNPLACED: Scenario[] = QUIET_PAGE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace(
    "quiet-page-review-",
    "quiet-page-unplaced-review-",
  ),
  click: [...(scenario.click ?? []), "button.unplaced-open"],
}));

/**
 * Decision first in the detail panel: the quiet-page review with ai-5
 * open and Teamwork Graph finding two page owners. Light and dark,
 * laptop and small screen.
 */
const QUIET_DETAIL: Scenario[] = QUIET_PAGE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("quiet-page-review-", "quiet-detail-review-"),
  modal: { view: "review", threatId: "ai-5" },
  responses: {
    ...scenario.responses,
    graphQuery: {
      ok: true,
      key: "made-up-query-key",
      pageAri: "ari:cloud:confluence:made-up-cloud:page/1",
    },
    requestTeamworkGraph: graphFound,
  },
}));

/** The same panel with its three rows opened. */
const QUIET_DETAIL_OPEN: Scenario[] = QUIET_DETAIL.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace(
    "quiet-detail-review-",
    "quiet-detail-open-review-",
  ),
  click: [
    ...(scenario.click ?? []),
    'button[aria-controls="detail-row-steps"]',
    'button[aria-controls="detail-row-done"]',
    'button[aria-controls="detail-row-owners"]',
  ],
}));

/** The same panel with Dismiss pressed: the bar asks for a reason. */
const QUIET_DETAIL_DISMISS: Scenario[] = QUIET_DETAIL.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace(
    "quiet-detail-review-",
    "quiet-detail-dismiss-review-",
  ),
  click: [...(scenario.click ?? []), ".detail-actions button:not(.primary)"],
}));

/**
 * A readable map band: the quiet-page review in Page and map as it
 * opens, with no deep link, so the first threat to review is open.
 */
const QUIET_MAP: Scenario[] = QUIET_PAGE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("quiet-page-review-", "quiet-map-review-"),
  modal: { view: "review" },
}));

/** The same band with ai-3 open. */
const QUIET_MAP_OPEN: Scenario[] = QUIET_PAGE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("quiet-page-review-", "quiet-map-open-review-"),
}));

/** The same review in Map only, which keeps its full size and behavior. */
const QUIET_MAP_ONLY: Scenario[] = QUIET_PAGE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("quiet-page-review-", "quiet-map-only-review-"),
  click: ['button[data-mode="map-only"]'],
}));

/**
 * The 500 px layout: the quiet-detail review (ai-5 open, two page owners)
 * in Page and map. On a small screen the open threat is a card under its
 * sentence; on a laptop nothing changes.
 */
const QUIET_NARROW: Scenario[] = QUIET_DETAIL.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("quiet-detail-review-", "quiet-narrow-review-"),
}));

/** The same card with Fix and details opened in place. */
const QUIET_NARROW_DETAILS: Scenario[] = QUIET_NARROW.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace(
    "quiet-narrow-review-",
    "quiet-narrow-details-review-",
  ),
  click: [...(scenario.click ?? []), "button.card-details-toggle"],
}));

/** The same card with Dismiss pressed: it asks for a reason. */
const QUIET_NARROW_DISMISS: Scenario[] = QUIET_NARROW.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace(
    "quiet-narrow-review-",
    "quiet-narrow-dismiss-review-",
  ),
  click: [...(scenario.click ?? []), ".detail-actions button:not(.primary)"],
}));

/** The same review in Map only: on a small screen the card is under the map. */
const QUIET_NARROW_MAP_ONLY: Scenario[] = QUIET_NARROW.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace(
    "quiet-narrow-review-",
    "quiet-narrow-map-only-review-",
  ),
  click: [...(scenario.click ?? []), 'button[data-mode="map-only"]'],
}));

/**
 * Show in page on the 500 px card: the quiet-narrow review as it opens,
 * then with Fix and details opened. The button sits on the card itself.
 */
const SHOWCARD: Scenario[] = QUIET_NARROW.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("quiet-narrow-review-", "showcard-review-"),
}));

/** The same card with Fix and details opened: no second Show in page. */
const SHOWCARD_DETAILS: Scenario[] = QUIET_NARROW_DETAILS.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace(
    "quiet-narrow-details-review-",
    "showcard-details-review-",
  ),
}));

/**
 * The quiet-narrow review with every threat dismissed, so the default
 * filter matches nothing, then More, Add a threat. With the form open the
 * "No threats match" line stays hidden, at 500 px as at 1440.
 */
const NOMATCH_ADD: Scenario[] = QUIET_NARROW.map((scenario) => {
  const response = scenario.responses.loadDraft as MacroResponse;
  if (!response.ok || response.state.draft === null) {
    throw new Error("The macro answer has no draft.");
  }
  return {
    ...scenario,
    name: scenario.name.replace("quiet-narrow-review-", "nomatch-add-review-"),
    // No threat id: one opened from the card would show past the filter.
    modal: { view: "review" },
    responses: {
      ...scenario.responses,
      loadDraft: {
        ...response,
        state: {
          ...response.state,
          draft: {
            ...response.state.draft,
            threats: response.state.draft.threats.map((threat) => ({
              ...threat,
              review: {
                status: "dismissed" as const,
                dismissReason: "already_handled" as const,
                reviewedBy: "5b10ac8d82e05b22cc7d4ef5",
                reviewedAt: "2026-12-09T15:00:00Z",
              },
            })),
          },
        },
      },
    },
    click: ["button.more-button", 'button[role="menuitem"]:has-text("Add")'],
  };
});

/**
 * The band's focus view: the quiet-page review in Page and map with ai-3
 * open, so the band draws only its part and the parts one flow away.
 */
const BAND_FOCUS: Scenario[] = QUIET_PAGE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("quiet-page-review-", "band-focus-review-"),
}));

/**
 * The same band with nothing picked: every threat dismissed, so the
 * default filter shows none and the band draws the whole map.
 */
const BAND_NONE: Scenario[] = NOMATCH_ADD.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("nomatch-add-review-", "band-none-review-"),
  click: [],
}));

/** Band PR 2, a threat picked: the focus view stays as it was. */
const BAND2_PICKED: Scenario[] = BAND_FOCUS.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("band-focus-review-", "band2-picked-review-"),
}));

/**
 * Band PR 2, nothing picked on the refunds map: 1789 x 329 units, so
 * fitted whole its names fall under 11 px and the band is a summary.
 */
const BAND2_NONE: Scenario[] = BAND_NONE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("band-none-review-", "band2-none-review-"),
}));

/** The parts of a three-part map, for BAND2_FIT. */
const smallModel: SavedSystemModel = {
  ...refundsModel,
  model: {
    ...refundsModel.model,
    boundaries: [{ id: "b2", name: "Acme cloud", source: ["s21"] }],
    components: [
      component("c2", "Website and app", "process", null),
      component("c3", "Refunds API", "process", "b2"),
      component("c6", "Refunds database", "store", "b2"),
    ],
    flows: [
      flow("f2", "c2", "c3", "Order ID and amount", true),
      flow("f7", "c3", "c6", "Refund row", false),
    ],
  },
};

/**
 * Band PR 2, nothing picked on a three-part map, with every threat on
 * Refunds API: small enough to fit whole at 11 px names or more.
 */
const BAND2_FIT: Scenario[] = BAND2_NONE.map((scenario) => {
  const response = scenario.responses.loadDraft as MacroResponse;
  if (!response.ok || response.state.draft === null) {
    throw new Error("The macro answer has no draft.");
  }
  return {
    ...scenario,
    name: scenario.name.replace("band2-none-review-", "band2-fit-review-"),
    responses: {
      ...scenario.responses,
      loadDraft: {
        ...response,
        state: {
          ...response.state,
          model: smallModel,
          draft: {
            ...response.state.draft,
            threats: response.state.draft.threats.map((threat) => ({
              ...threat,
              part: "Refunds API",
            })),
          },
        },
      },
    },
  };
});

/** Band PR 3, a threat picked: "+N" on every part but its own. */
const BAND3_PICKED: Scenario[] = BAND2_PICKED.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("band2-picked-review-", "band3-picked-review-"),
}));

/** Band PR 3, nothing picked on the three-part map: "+N" only. */
const BAND3_NONE: Scenario[] = BAND2_FIT.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("band2-fit-review-", "band3-none-review-"),
}));

/** Band PR 4, a threat picked: one Open full map link, no zoom buttons. */
const BAND4_PICKED: Scenario[] = BAND3_PICKED.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("band3-picked-review-", "band4-picked-review-"),
}));

/** Band PR 4, nothing picked on the three-part map: the same one link. */
const BAND4_NONE: Scenario[] = BAND3_NONE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("band3-none-review-", "band4-none-review-"),
}));

/** Band PR 5, a threat picked: a still after the 150 ms fade ends. */
const BAND5_PICKED: Scenario[] = BAND4_PICKED.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("band4-picked-review-", "band5-picked-review-"),
}));

/** Band PR 5, nothing picked: a still after the 150 ms fade ends. */
const BAND5_NONE: Scenario[] = BAND4_NONE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("band4-none-review-", "band5-none-review-"),
}));

/**
 * Band follow-up 1, a threat picked: under 600 px wide the band is a
 * one-line flow strip; at 1440 the focus view is unchanged.
 */
const BANDF1_PICKED: Scenario[] = BAND5_PICKED.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("band5-picked-review-", "bandf1-picked-review-"),
}));

/**
 * Band follow-up 1, nothing picked on the refunds map: under 600 px wide
 * the boundary summary as text; at 1440 the summary boxes are unchanged.
 */
const BANDF1_NONE: Scenario[] = BAND2_NONE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("band2-none-review-", "bandf1-none-review-"),
}));

/** Opens Show, picks one severity, then closes the menu. */
const showOnly = (severity: string): string[] => [
  "button.show-button",
  `button[role="menuitemcheckbox"]:has-text("${severity}")`,
  "button.show-button",
];

/**
 * Band follow-up 2, a threat picked with Show set to Medium: ai-3 stays
 * picked, and "+N" counts only Medium threats, so ai-1 (Critical, on the
 * same part) is no longer counted.
 */
const BANDF2_PICKED: Scenario[] = BANDF1_PICKED.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("bandf1-picked-review-", "bandf2-picked-review-"),
  click: [...(scenario.click ?? []), ...showOnly("Medium")],
}));

/**
 * Band follow-up 2, nothing picked with Show set to Low on the all
 * dismissed refunds map: the filter shows none, so the summary (boxes at
 * 1440, text at 500) counts 0 threats per boundary.
 */
const BANDF2_NONE: Scenario[] = BANDF1_NONE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("bandf1-none-review-", "bandf2-none-review-"),
  click: [...(scenario.click ?? []), ...showOnly("Low")],
}));

/**
 * Band follow-up 3, the picked part's "+N" focused from the keyboard:
 * Shift shows the focus ring without picking anything.
 */
const BANDF3_FOCUS: Scenario[] = BANDF1_PICKED.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("bandf1-picked-review-", "bandf3-focus-review-"),
  keys: { focus: ".node.picked .more-badge", press: ["Shift"] },
}));

/**
 * Band follow-up 3, Enter on that "+N": the part's next shown threat is
 * picked and the focus ring comes back to the part's "+N".
 */
const BANDF3_ENTER: Scenario[] = BANDF1_PICKED.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("bandf1-picked-review-", "bandf3-enter-review-"),
  keys: { focus: ".node.picked .more-badge", press: ["Enter"] },
}));

/**
 * Band follow-up 4, j pressed with a band control focused: the band
 * redraws for the next threat and the focus ring stays. At 1440 on the
 * picked part's chip (now the next threat's part); at 500, where the band
 * is the flow strip, on Open full map.
 */
const BANDF4_KEEP: Scenario[] = BANDF1_PICKED.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("bandf1-picked-review-", "bandf4-keep-review-"),
  keys: {
    focus: scenario.name.endsWith("-500")
      ? ".open-full-map"
      : ".map-band .part-chip.picked",
    press: ["j"],
  },
}));

/** The parts of a two-part map, for band follow-up 5. */
const twoPartModel: SavedSystemModel = {
  ...refundsModel,
  model: {
    ...refundsModel.model,
    boundaries: [{ id: "b2", name: "Acme cloud", source: ["s21"] }],
    components: [
      component("c2", "Website and app", "process", null),
      component("c3", "Refunds API", "process", "b2"),
    ],
    flows: [flow("f2", "c2", "c3", "Order ID and amount", true)],
  },
};

/** The scenario on the given map, every threat on Refunds API. */
const onModel =
  (model: SavedSystemModel) =>
  (scenario: Scenario, name: string): Scenario => {
    const response = scenario.responses.loadDraft as MacroResponse;
    if (!response.ok || response.state.draft === null) {
      throw new Error("The macro answer has no draft.");
    }
    return {
      ...scenario,
      name,
      responses: {
        ...scenario.responses,
        loadDraft: {
          ...response,
          state: {
            ...response.state,
            model,
            draft: {
              ...response.state.draft,
              threats: response.state.draft.threats.map((threat) => ({
                ...threat,
                part: "Refunds API",
              })),
            },
          },
        },
      },
    };
  };

/** The scenario on the two-part map, every threat on Refunds API. */
const onTwoParts = onModel(twoPartModel);

/**
 * Band follow-up 5, a threat picked on a two-part map: the focus view at
 * normal size, centered, not fitted large. At 500 the flow strip.
 */
const BANDF5_PICKED: Scenario[] = BANDF1_PICKED.map((scenario) =>
  onTwoParts(
    scenario,
    scenario.name.replace("bandf1-picked-review-", "bandf5-picked-review-"),
  ),
);

/**
 * Band follow-up 5, nothing picked on a two-part map: the whole map at
 * normal size, centered. At 500 the text summary.
 */
const BANDF5_NONE: Scenario[] = BANDF1_NONE.map((scenario) =>
  onTwoParts(
    scenario,
    scenario.name.replace("bandf1-none-review-", "bandf5-none-review-"),
  ),
);

/**
 * Small 1, a threat picked on a three-part map: the focus view at normal
 * size at most, centered, not fitted large. At 500 the flow strip.
 */
const SMALL1_PICKED: Scenario[] = BANDF1_PICKED.map((scenario) =>
  onModel(smallModel)(
    scenario,
    scenario.name.replace("bandf1-picked-review-", "small1-picked-review-"),
  ),
);

/**
 * Small 1, nothing picked on a three-part map: the whole map at normal
 * size, centered. At 500 the text summary.
 */
const SMALL1_NONE: Scenario[] = BANDF1_NONE.map((scenario) =>
  onModel(smallModel)(
    scenario,
    scenario.name.replace("bandf1-none-review-", "small1-none-review-"),
  ),
);

/**
 * Small 2, a threat picked: at 500 the flow strip, its names buttons
 * (the picked one bold); a part with no shown threat stays text.
 */
const SMALL2_PICKED: Scenario[] = BANDF1_PICKED.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("bandf1-picked-review-", "small2-picked-review-"),
}));

/** Small 2, nothing picked: the boundary summary stays text at 500. */
const SMALL2_NONE: Scenario[] = BANDF1_NONE.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("bandf1-none-review-", "small2-none-review-"),
}));

/**
 * Small 2, at 500 only: Enter on a strip name that is not the picked
 * part. Its first shown threat is picked, the strip redraws around it,
 * and the focus ring stays on that name.
 */
const SMALL2_FOCUS: Scenario[] = BANDF1_PICKED.filter(({ name }) =>
  name.endsWith("-500"),
).map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("bandf1-picked-review-", "small2-focus-review-"),
  keys: { focus: ".flow-strip-part:not([aria-current])", press: ["Enter"] },
}));

/** The Event pipeline sample as the macro answers it (event-pipeline.ts),
 * with its map or another one. */
const epMacro = (model: SavedSystemModel = EP_MODEL): MacroResponse =>
  stamped(
    {
      ok: true,
      state: {
        ...doneMacro.state,
        draft: {
          pageTitle: "Rebar sample: Event pipeline notes",
          pageVersion: 1,
          threats: EP_THREATS,
          notes: [],
        },
        sentences: EP_SENTENCES,
        model,
      },
    },
    12,
  );

/** The Event pipeline page's sections, as sentenceSections answers. */
const epSections = {
  ok: true,
  sections: pageSections(EP_ADF).map(({ heading, from, to }) => ({
    heading,
    from,
    to,
  })),
};

/**
 * The band never crops: the Event pipeline sample in Page and map with
 * threat 4 (backpressure, on Collector), 7 (card numbers at rest, on
 * Raw-events topic) or 11 (replay double count, on Loader) open, light
 * and dark, at 1440, 1024, 800 and 500 wide. The focus view fits whole
 * with 16 px padding, or the band is the flow strip.
 */
const NO_CROP: Scenario[] = (["light", "dark"] as const).flatMap((theme) =>
  ([1440, 1024, 800, 500] as const).flatMap((width) =>
    (
      [
        [4, "ep-backpressure"],
        [7, "sensitive-data-at-rest"],
        [11, "ep-replay"],
      ] as const
    ).map(([number, threatId]) => ({
      name: `no-crop-pin${String(number)}-${theme}-${String(width)}`,
      bundle: "map" as const,
      moduleKey: "rebar-threat-model",
      modal: { view: "review", threatId },
      theme,
      click: ['button[data-mode="page-and-map"]'],
      responses: {
        loadDraft: epMacro(),
        loadSettings: settingsPage,
        sentenceSections: epSections,
        pageBlocks: { ...epSections, blocks: pageBlocks(EP_ADF) },
      },
      width,
      height: 900,
    })),
  ),
);

/**
 * Flow labels never overlap (Band PR B): the NO_CROP screens again, named
 * edge-*, so they can be set beside no-crop-* (main before this change).
 */
const EDGE: Scenario[] = NO_CROP.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("no-crop-", "edge-"),
}));

/**
 * A hidden flow label shown by keyboard focus: threat 3 (silent drop, on
 * Enricher) open, where "Event with geo and device" would cross its own
 * line; Shift+Tab from Raw-events topic's "+2" (the next stop after the
 * flows, which draw before the parts) focuses that flow.
 */
const EDGE_FOCUS: Scenario[] = (["light", "dark"] as const).flatMap((theme) =>
  ([1440, 1024] as const).flatMap((width) => {
    const base = NO_CROP.find(({ name }) =>
      name.startsWith(`no-crop-pin4-${theme}-${String(width)}`),
    );
    return base === undefined
      ? []
      : [
          {
            ...base,
            name: `edge-focus-pin3-${theme}-${String(width)}`,
            modal: { view: "review", threatId: "ep-silent-drop" },
            keys: {
              focus: '.more-badge[data-part="c5"]',
              press: ["Shift+Tab"],
            },
          },
          {
            ...base,
            name: `edge-rest-pin3-${theme}-${String(width)}`,
            modal: { view: "review", threatId: "ep-silent-drop" },
          },
        ];
  }),
);

/**
 * Severity tags PR 1: the Event pipeline sample with threat 7 (card
 * numbers at rest) open, in each of the three views, light and dark, at
 * 1440 and 500 wide. The `-peek` screens focus the picked sentence's
 * gutter tag, so its list shows as a popover. No sentence of this sample
 * has two threats, so `sevtag-plus-list-*` shows the +N list pinned open
 * on the three-on-one review (QUIET_PAGE_LIST).
 */
const SEVTAG: Scenario[] = (["light", "dark"] as const).flatMap((theme) =>
  ([1440, 500] as const).flatMap((width) => {
    const base = NO_CROP.find(
      ({ name }) => name === `no-crop-pin7-${theme}-${String(width)}`,
    );
    if (base === undefined) {
      return [];
    }
    const views = (
      ["page-and-map", "map-only", "page-only"] as const
    ).map<Scenario>((mode) => ({
      ...base,
      name: `sevtag-${mode}-${theme}-${String(width)}`,
      click: [`button[data-mode="${mode}"]`],
    }));
    return [
      ...views,
      {
        ...base,
        name: `sevtag-peek-${theme}-${String(width)}`,
        keys: {
          focus: '.gutter-group > button[aria-current="true"]',
          press: [],
          keepScroll: true,
        },
      },
    ];
  }),
);

const SEVTAG_PLUS: Scenario[] = QUIET_PAGE_LIST.map((scenario) => ({
  ...scenario,
  name: scenario.name.replace("quiet-page-list-review-", "sevtag-plus-list-"),
}));

/**
 * Severity tags PR 2: map parts show one chip counting their threats by
 * severity in words, in place of numbered pins. Threat 7 (sensitive data at
 * rest, on Raw-events topic) picked, as in SEVTAG, in the two views with a
 * map; `sevchip-list-*` focuses the picked part's chip to show its list.
 */
const SEVCHIP: Scenario[] = SEVTAG.flatMap((scenario) => {
  if (!/^sevtag-(page-and-map|map-only)-/.test(scenario.name)) {
    return [];
  }
  const shot = {
    ...scenario,
    name: scenario.name.replace("sevtag-", "sevchip-"),
  };
  if (scenario.width === 500) {
    return [shot];
  }
  // Raw-events topic's focus view is the flow strip at 1440, so the band's
  // chip shows with the Dead-letter threat picked, whose view draws.
  const shots = shot.name.includes("page-and-map")
    ? [
        shot,
        {
          ...shot,
          name: shot.name.replace("sevchip-", "sevchip-band-"),
          modal: { view: "review", threatId: "ep-dead-letter" },
        },
      ]
    : [shot];
  // Focus on the picked chip shows its list; threat 7's band is the strip,
  // which has no chip.
  const list = { focus: ".part-chip.picked", press: [], keepScroll: true };
  return shots.flatMap((one) =>
    one.name.startsWith("sevchip-page-and-map-")
      ? [one]
      : [one, { ...one, name: `${one.name}-list`, keys: list }],
  );
});

/**
 * Severity tags PR 3: the panel and the 500 px card name threats by
 * severity, with no number. Threat 7 picked, as in SEVTAG, in the three
 * views, light and dark, at 1440 and 500. At 500 the card's Fix and
 * details is opened so its "Also on Raw-events topic" rows show.
 */
const SEVWORD: Scenario[] = SEVTAG.flatMap((scenario) =>
  /^sevtag-(page-and-map|map-only|page-only)-/.test(scenario.name)
    ? [
        {
          ...scenario,
          name: scenario.name.replace("sevtag-", "sevword-"),
          click:
            scenario.width === 500
              ? [...(scenario.click ?? []), ".card-details-toggle"]
              : scenario.click,
        },
      ]
    : [],
);

/**
 * Severity follow-up 1: a part chip's list never covers its part's name,
 * and stays open while the chip has keyboard focus. Threat 7 picked in
 * Map only, light and dark, at 1440 and 500, its chip given keyboard
 * focus (Shift first), so the list shows.
 */
const SEVLIST: Scenario[] = SEVTAG.flatMap((scenario) =>
  scenario.name.startsWith("sevtag-map-only-")
    ? [
        {
          ...scenario,
          name: scenario.name.replace("sevtag-", "sevlist-"),
          keys: {
            focus: ".part-chip.picked",
            press: [],
            keepScroll: true,
            keyboard: true,
          },
        },
      ]
    : [],
);

/**
 * Severity follow-up 2: Esc on a gutter tag's focus list hides it and
 * keeps focus on the tag. Threat 7 picked in Page and map, light and dark,
 * at 1440 and 500: the picked tag gets keyboard focus, Tab moves onto the
 * list's row, Esc hides the list. Before, focus fell to the page; after,
 * the tag shows its focus ring.
 */
const SEVESC: Scenario[] = SEVTAG.flatMap((scenario) =>
  scenario.name.startsWith("sevtag-peek-")
    ? [
        {
          ...scenario,
          name: scenario.name.replace("sevtag-peek-", "sevesc-"),
          keys: {
            focus: '.gutter-group > button[aria-current="true"]',
            press: ["Tab", "Escape"],
            keepScroll: true,
            keyboard: true,
          },
        },
      ]
    : [],
);

/**
 * Review view item 1: "7 of 17" is a button that opens every shown
 * threat in review order. Threat 7 (card numbers at rest, on Raw-events
 * topic) picked in Page and map, light and dark, at 1440 and 500:
 * `order-closed-*` as the review opens, `order-open-*` after Enter on the
 * button, `order-pick-*` after Enter, Down and Enter, so threat 8 is open
 * and its row scrolled into view.
 */
const ORDER: Scenario[] = SEVTAG.flatMap((scenario) => {
  if (!scenario.name.startsWith("sevtag-page-and-map-")) {
    return [];
  }
  const name = (kind: string): string =>
    scenario.name.replace("sevtag-page-and-map-", `order-${kind}-`);
  const keys = (press: string[]): Scenario["keys"] => ({
    focus: ".detail-nav .order-button",
    press,
    keepScroll: true,
    keyboard: true,
  });
  return [
    { ...scenario, name: name("closed") },
    { ...scenario, name: name("open"), keys: keys(["Enter"]) },
    {
      ...scenario,
      name: name("pick"),
      keys: keys(["Enter", "ArrowDown", "Enter"]),
    },
  ];
});

/**
 * Review view item 2: the picked threat's tag beside every sentence it
 * quotes. Synthetic for this case: threat 7 (card numbers at rest) quotes
 * only s27 in EP_THREATS, so here it also quotes s23 ("raw-events; 90
 * days; full payloads."). EP_THREATS stays as the rule pack drafts it.
 * Its tag sits on s23, the first in page order; s27 has no tag of its
 * own. Threat 7 picked in Page and map, light and dark, at 1440 and 500.
 */
const twoQuotes = (
  threatId = "sensitive-data-at-rest",
  sid = "s23",
): MacroResponse => {
  const threats = EP_THREATS.map((threat) =>
    threat.id === threatId
      ? {
          ...threat,
          source: [...threat.source, sid],
          quotes: [
            ...threat.quotes,
            EP_SENTENCES.find((one) => one.sid === sid)?.text ?? "",
          ],
        }
      : threat,
  );
  const macro = epMacro();
  if (!macro.ok || macro.state.draft === null) {
    throw new Error("The macro answer has no draft.");
  }
  return {
    ...macro,
    state: { ...macro.state, draft: { ...macro.state.draft, threats } },
  };
};

const QUOTETAG: Scenario[] = SEVTAG.flatMap((scenario) =>
  scenario.name.startsWith("sevtag-page-and-map-")
    ? [
        {
          ...scenario,
          name: scenario.name.replace("sevtag-page-and-map-", "quotetag-"),
          responses: { ...scenario.responses, loadDraft: twoQuotes() },
        },
      ]
    : [],
);

/**
 * Own tag follow-up: a sentence holding the picked threat shows that
 * threat's own tag, ringed, with +N for the rest. `owntag-pin7-*`:
 * threat 7 (card numbers at rest, High) picked, synthetic for this case:
 * it also quotes s21, whose own tag is the SQL threat (Critical).
 * Before, s21 showed a ringed CRITICAL; after, a ringed HIGH and +1.
 * `owntag-medium-*`: threat 11 (replay double count, Medium, on s34)
 * picked, the sample as is: its row holds HIGH on s33 too, and only the
 * MEDIUM tag is ringed. Page and map, light and dark, at 1440 and 500.
 */
const OWNTAG: Scenario[] = SEVTAG.flatMap((scenario) =>
  scenario.name.startsWith("sevtag-page-and-map-")
    ? [
        {
          ...scenario,
          name: scenario.name.replace("sevtag-page-and-map-", "owntag-pin7-"),
          responses: {
            ...scenario.responses,
            loadDraft: twoQuotes("sensitive-data-at-rest", "s21"),
          },
        },
        {
          ...scenario,
          name: scenario.name.replace("sevtag-page-and-map-", "owntag-medium-"),
          modal: { view: "review", threatId: "ep-replay" },
        },
      ]
    : [],
);

/**
 * Keys follow-up: the Keys popover open with threat 7 (card numbers at
 * rest) picked in Page and map, light and dark, at 1440 and 500, so its
 * jump list lines show.
 */
const KEYSJUMP: Scenario[] = SEVTAG.flatMap((scenario) =>
  scenario.name.startsWith("sevtag-page-and-map-")
    ? [
        {
          ...scenario,
          name: scenario.name.replace("sevtag-page-and-map-", "keysjump-"),
          click: [...(scenario.click ?? []), "button.keys-button"],
        },
      ]
    : [],
);

/**
 * Jump list follow-up 2: threat 7 (card numbers at rest) picked in Page
 * and map, light and dark, at 1440 and 500; Enter opens the jump list,
 * then real mouse presses on the list's scrollbar track near its bottom
 * and on the list's own padding beside a row. 520 px tall, as a modal on
 * a short window, so the 12 rows overflow the list's 60vh and it scrolls.
 * Before the fix the padding press closed the list; after, it stays open,
 * scrolled down by the scrollbar press.
 */
const JUMPCLICK: Scenario[] = ORDER.flatMap((scenario) =>
  scenario.name.startsWith("order-open-")
    ? [
        {
          ...scenario,
          name: scenario.name.replace("order-open-", "jumpclick-"),
          height: 520,
          pressInside: ".order-list",
        },
      ]
    : [],
);

/**
 * Tag order follow-up 3: threat 7 (card numbers at rest) picked in Page
 * and map, light and dark, at 1440 and 500, on a window tall enough to
 * show the row of s12 to s15, LOW on s13 and HIGH on s14. Before the
 * change it reads LOW, HIGH (sentence order); after, HIGH, LOW.
 */
const TAGORDER: Scenario[] = SEVTAG.flatMap((scenario) =>
  scenario.name.startsWith("sevtag-page-and-map-")
    ? [
        {
          ...scenario,
          name: scenario.name.replace("sevtag-page-and-map-", "tagorder-"),
          height: scenario.width === 500 ? 2000 : 1300,
        },
      ]
    : [],
);

/**
 * Tag column: threat 7 (card numbers at rest) picked in Page and map,
 * light and dark, at 1440 and 500, Enter on "7 of 17" opens the jump
 * list. Its rows and the panel's "Also on Raw-events topic" rows put the
 * severity tag in a fixed column, so every title starts at one x, left
 * aligned. 1300 px tall at 1440 so the Also on rows show under the list.
 */
const TAGCOL: Scenario[] = ORDER.flatMap((scenario) =>
  scenario.name.startsWith("order-open-")
    ? [
        {
          ...scenario,
          name: scenario.name.replace("order-open-", "tagcol-"),
          height: scenario.width === 500 ? scenario.height : 1300,
        },
      ]
    : [],
);

/**
 * Card legend: the Event pipeline sample's page card, light and dark, at
 * 1440 and 500, with the critical threat accepted and one medium
 * dismissed (made up here; the sample stores no decisions). The legend
 * counts the 10 left to review, as the headline does; "Reviewed so far:
 * 2 of 12" is the only total.
 */
const epDecided = (): MacroResponse => {
  const macro = epMacro();
  if (!macro.ok || macro.state.draft === null) {
    throw new Error("The macro answer has no draft.");
  }
  const decided: Record<string, "accepted" | "dismissed"> = {
    "ep-sql": "accepted",
    "ep-backpressure": "dismissed",
  };
  const threats = macro.state.draft.threats.map((threat) => {
    const status = decided[threat.id];
    return status === undefined
      ? threat
      : { ...threat, review: { ...threat.review, status } };
  });
  return {
    ...macro,
    state: { ...macro.state, draft: { ...macro.state.draft, threats } },
  };
};

/**
 * Map labels whole, strip parts once: threat 7 (sensitive data at rest,
 * on Raw-events topic) picked, light and dark, at 1440 and 500.
 * `maplabel-band-*` is Page and map (the band is the flow strip for this
 * part at both widths). `maplabel-maponly-*` is Map only with keyboard
 * focus on "Partner events with partner_id" (30 characters, cut to 28
 * with "…" before), so its whole label shows. `twoway-strip-*` adds the
 * made-up "Offset commit" flow back from Enricher (EP_MODEL_TWO_WAY), so
 * the strip shows Enricher once, left, with a two-way arrow.
 */
const MAPLABEL: Scenario[] = (["light", "dark"] as const).flatMap((theme) =>
  ([1440, 500] as const).flatMap((width) => {
    const base = NO_CROP.find(
      ({ name }) => name === `no-crop-pin7-${theme}-${String(width)}`,
    );
    if (base === undefined) {
      return [];
    }
    const tail = `${theme}-${String(width)}`;
    return [
      { ...base, name: `maplabel-band-${tail}` },
      {
        ...base,
        name: `maplabel-maponly-${tail}`,
        click: ['button[data-mode="map-only"]'],
        keys: { focus: '.flow[data-flow="f2"]', press: [], keyboard: true },
      },
      {
        ...base,
        name: `twoway-strip-${tail}`,
        responses: {
          ...base.responses,
          loadDraft: epMacro(EP_MODEL_TWO_WAY),
        },
      },
    ];
  }),
);

/**
 * A 120-character flow label (LONG_LABEL on Clean-events topic to Loader,
 * EP_MODEL_LONG_LABEL) wraps, so the map never grows wider than its
 * frame: threat 11 (replay double count, on Loader) picked, light and
 * dark, at 1440 and 500. `longlabel-band-*` is Page and map (the focus
 * view at 1440, the flow strip at 500); `longlabel-maponly-*` is Map only
 * with keyboard focus on that flow, so a hidden label shows as its tip.
 */
const LONGLABEL: Scenario[] = (["light", "dark"] as const).flatMap((theme) =>
  ([1440, 500] as const).flatMap((width) => {
    const base = NO_CROP.find(
      ({ name }) => name === `no-crop-pin11-${theme}-${String(width)}`,
    );
    if (base === undefined) {
      return [];
    }
    const tail = `${theme}-${String(width)}`;
    const responses = {
      ...base.responses,
      loadDraft: epMacro(EP_MODEL_LONG_LABEL),
    };
    return [
      { ...base, name: `longlabel-band-${tail}`, responses },
      {
        ...base,
        name: `longlabel-maponly-${tail}`,
        responses,
        click: ['button[data-mode="map-only"]'],
        keys: { focus: '.flow[data-flow="f8"]', press: [], keyboard: true },
      },
    ];
  }),
);

const CARD_LEGEND: Scenario[] = (["light", "dark"] as const).flatMap((theme) =>
  ([1440, 500] as const).map((width) => ({
    name: `cardlegend-${theme}-${String(width)}`,
    bundle: "map" as const,
    moduleKey: "rebar-threat-model",
    theme,
    responses: {
      loadDraft: epDecided(),
      loadSettings: settingsPage,
      sentenceSections: epSections,
    },
    width,
    height: width === 500 ? 760 : 460,
  })),
);

/** Every screen the harness renders, before and after a change. */
export const SCENARIOS: Scenario[] = [
  ...LOOK_945,
  ...LONGLABEL,
  ...MAPLABEL,
  ...CARD_LEGEND,
  ...TAGCOL,
  ...OWNTAG,
  ...TAGORDER,
  ...JUMPCLICK,
  ...KEYSJUMP,
  ...QUOTETAG,
  ...ORDER,
  ...SEVESC,
  ...SEVLIST,
  ...SEVWORD,
  ...SEVCHIP,
  ...SEVTAG,
  ...SEVTAG_PLUS,
  ...EDGE_FOCUS,
  ...EDGE,
  ...NO_CROP,
  ...SMALL2_PICKED,
  ...SMALL2_NONE,
  ...SMALL2_FOCUS,
  ...SMALL1_PICKED,
  ...SMALL1_NONE,
  ...BANDF5_PICKED,
  ...BANDF5_NONE,
  ...BANDF4_KEEP,
  ...BANDF3_FOCUS,
  ...BANDF3_ENTER,
  ...BANDF2_PICKED,
  ...BANDF2_NONE,
  ...BANDF1_PICKED,
  ...BANDF1_NONE,
  ...BAND5_PICKED,
  ...BAND5_NONE,
  ...BAND4_PICKED,
  ...BAND4_NONE,
  ...BAND3_PICKED,
  ...BAND3_NONE,
  ...BAND2_PICKED,
  ...BAND2_NONE,
  ...BAND2_FIT,
  ...BAND_FOCUS,
  ...BAND_NONE,
  ...NOMATCH_ADD,
  ...SHOWCARD_DETAILS,
  ...SHOWCARD,
  ...QUIET_NARROW_MAP_ONLY,
  ...QUIET_NARROW_DISMISS,
  ...QUIET_NARROW_DETAILS,
  ...QUIET_NARROW,
  ...QUIET_MAP_ONLY,
  ...QUIET_MAP_OPEN,
  ...QUIET_MAP,
  ...QUIET_DETAIL_DISMISS,
  ...QUIET_DETAIL_OPEN,
  ...QUIET_DETAIL,
  ...QUIET_PAGE_UNPLACED,
  ...QUIET_PAGE_LIST,
  ...QUIET_PAGE,
  ...QUIET_KEYS,
  ...QUIET_SHOW,
  ...QUIET_HEADER,
  ...COUNT_LIST,
  ...FAINT_UNDERLINE,
  ...NARROW_REVIEW,
  ...MINIMAP_LABEL,
  ...MINIMAP_TIP,
  ...COUNT_BADGE,
  ...LEGEND,
  ...BODY_FONT,
  ...REDRAFT,
  ...REDRAFT_NOT_DESIGN,
  ...TG_CONTEXT,
  ...BOLD_STORIES,
  ...BOLD_REVIEW,
  ...BOLD_CARD,
  ...LOGO,
  ...RD2_PANEL,
  ...STORY_LINKS,
  ...LIVE_FIX,
  ...REDESIGN,
  {
    name: "welcome-loading",
    bundle: "welcome",
    moduleKey: "rebar-welcome",
    responses: { loadWelcome: "pending" },
    width: 1280,
    height: 400,
  },
  {
    name: "welcome",
    bundle: "welcome",
    moduleKey: "rebar-welcome",
    responses: { loadWelcome: welcome(projects) },
    width: 1280,
    height: 1500,
  },
  {
    name: "welcome-narrow",
    bundle: "welcome",
    moduleKey: "rebar-welcome",
    responses: { loadWelcome: welcome(projects) },
    width: 700,
    height: 1800,
  },
  {
    name: "welcome-one-project",
    bundle: "welcome",
    moduleKey: "rebar-welcome",
    responses: { loadWelcome: welcome([{ key: "SBX", name: "Sandbox" }]) },
    width: 1280,
    height: 700,
  },
  ...(["light", "dark"] as const).flatMap((theme) => [
    {
      name: `welcome2-wide-${theme}`,
      bundle: "welcome" as const,
      moduleKey: "rebar-welcome",
      theme,
      responses: { loadWelcome: welcome(projects) },
      width: 1440,
      height: 1200,
    },
    {
      name: `welcome2-narrow-${theme}`,
      bundle: "welcome" as const,
      moduleKey: "rebar-welcome",
      theme,
      responses: { loadWelcome: welcome(projects) },
      width: 700,
      height: 1600,
    },
  ]),
  {
    name: "welcome2-jira-trouble-light",
    bundle: "welcome",
    moduleKey: "rebar-welcome",
    theme: "light",
    responses: {
      loadWelcome: welcome(
        [],
        "Rebar couldn't reach Jira to list your projects. If Rebar isn't installed in Jira on this site, ask an organization admin to install it there, then reload this page.",
      ),
    },
    width: 1440,
    height: 1000,
  },
  {
    name: "welcome2-no-projects-light",
    bundle: "welcome",
    moduleKey: "rebar-welcome",
    theme: "light",
    responses: { loadWelcome: welcome([]) },
    width: 1440,
    height: 1000,
  },
  {
    name: "settings",
    bundle: "welcome",
    moduleKey: "rebar-settings",
    responses: { loadSettings: settingsPage },
    width: 1280,
    height: 600,
  },
  {
    name: "macro-loading",
    bundle: "map",
    moduleKey: "rebar-threat-model",
    responses: { loadDraft: "pending" },
    width: 1000,
    height: 300,
  },
  {
    name: "macro",
    bundle: "map",
    moduleKey: "rebar-threat-model",
    responses: { loadDraft: macro, loadSettings: settingsPage },
    width: 1000,
    height: 1400,
  },
  {
    name: "macro-empty",
    bundle: "map",
    moduleKey: "rebar-threat-model",
    responses: {
      loadDraft: { ok: true, state: { ...macro.state, draft: null } },
      loadSettings: settingsPage,
    },
    width: 1000,
    height: 300,
  },
  {
    name: "byline",
    bundle: "map",
    moduleKey: "rebar-byline",
    responses: { loadDraft: macro, loadSettings: settingsPage },
    width: 480,
    height: 900,
  },
  {
    name: "review",
    bundle: "map",
    moduleKey: "rebar-threat-model",
    modal: { view: "review" },
    responses: { loadDraft: macro, loadSettings: settingsPage },
    width: 1440,
    height: 900,
  },
  {
    name: "jira-panel",
    bundle: "map",
    moduleKey: "rebar-story",
    responses: { loadStory: story },
    width: 420,
    height: 700,
  },
];
