import {
  Modal,
  makeInvoke,
  realtime,
  showFlag,
  view as forgeView,
} from "@forge/bridge";
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactElement,
  type SetStateAction,
} from "react";
import type {
  AddThreatRequest,
  Definitions,
  EditRequest,
  JiraTargetRequest,
  MacroResponse,
  MacroState,
  RefusedStories,
  ReviewRequest,
  ZoneRequest,
} from "../../../src/api/types";
import { LiveReload } from "./live";
import { Logo } from "./Logo";
import { Review } from "./Review";
import { linkedThreat } from "./review-model";
import { draftedText } from "./scorecard";
import { Spinner } from "./Spinner";
import { flagTitle } from "./stories-map";
import { SummaryCard } from "./SummaryCard";

const invoke = makeInvoke<Definitions>();

const UNREACHABLE =
  "Rebar couldn't reach its server. Reload the page to try again.";

/** How often to check on a running AI pass, and for how long. */
const POLL_MS = 5000;
const MAX_POLLS = 60;

/** Wait this long after a live message, so a burst of changes is one load. */
const LIVE_RELOAD_MS = 500;
/** Times to reopen the live channel after it fails before giving up. */
const MAX_REOPENS = 3;

type View =
  | { kind: "loading" }
  | { kind: "failed"; message: string }
  | {
      kind: "ready";
      state: MacroState;
      busy: boolean;
      message: string | null;
      notice: string | null;
      /** The page wasn't drafted because it doesn't look like a design. */
      notDesign: boolean;
      /** Stories Jira refused on the last click, if any. */
      refused: RefusedStories | null;
      /** Stories the last click created, so the notice can link them. */
      created?: { id: string; key: string }[] | null;
    };

/** The zone to send with a click, when the context gave one. */
function zoneRequest(timeZone: string | null): ZoneRequest {
  return timeZone === null ? {} : { timeZone };
}

/** The modal context that marks the full-screen review. */
export const REVIEW_MODAL = "review";

/** Inline in the page, or full screen in a modal opened by **Review**. */
type Mode = "macro" | "review";

/** Where the full-screen review opens: on a threat, or on the map. */
export interface ReviewStart {
  threatId?: string;
  focus?: "map" | "stories";
}

/**
 * The macro: a summary card of the page's threat model. Its buttons open
 * the full-screen review, a modal with the threat list, the picked threat
 * and the map side by side. Opened from the page menu, it starts the same
 * draft as the macro's Draft button instead of only loading.
 */
export function App({
  mode = "macro",
  startDraft = false,
  start = {},
  openLinked = false,
}: {
  mode?: Mode;
  startDraft?: boolean;
  start?: ReviewStart;
  /** Whether to open the review at a threat a Jira story asked for. */
  openLinked?: boolean;
}): ReactElement {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [siteUrl, setSiteUrl] = useState<string | null>(null);
  // The clicker's zone, so dates Rebar writes match the Jira panel's.
  const [timeZone, setTimeZone] = useState<string | null>(null);

  const settle = (response: MacroResponse): void => {
    setView((current) => {
      if (response.ok) {
        return {
          kind: "ready",
          state: response.state,
          busy: false,
          message: null,
          notice: response.notice ?? null,
          notDesign: response.notDesign === true,
          refused: response.refused ?? null,
          created: response.created ?? null,
        };
      }
      return current.kind === "ready"
        ? {
            ...current,
            busy: false,
            message: response.message,
            notice: null,
            notDesign: false,
            refused: null,
            created: null,
          }
        : { kind: "failed", message: response.message };
    });
  };

  // Whether the view can take a live load now: loaded, and no action of
  // the person's own running. Set early in run, so a reply racing the
  // re-render is held back.
  const idle = useRef(false);
  const live = useRef<LiveReload<MacroState> | null>(null);
  const isIdle = view.kind === "ready" && !view.busy;
  useEffect(() => {
    idle.current = isIdle;
    if (isIdle) {
      live.current?.idle();
    }
  }, [isIdle]);

  const run = (call: () => Promise<MacroResponse>): void => {
    idle.current = false;
    live.current?.hold();
    setView((current) =>
      current.kind === "ready" ? { ...current, busy: true } : current,
    );
    void call().then(settle, (error: unknown) => {
      console.error(error);
      settle({ ok: false, message: UNREACHABLE });
    });
  };

  useEffect(() => {
    forgeView.getContext().then(
      (context) => {
        setSiteUrl(context.siteUrl);
        setTimeZone(context.timezone);
      },
      (error: unknown) => {
        console.error("Couldn't read the site address", error);
      },
    );
    (startDraft ? invoke("draftThreats", {}) : invoke("loadDraft")).then(
      settle,
      (error: unknown) => {
        console.error(error);
        settle({ ok: false, message: UNREACHABLE });
      },
    );
  }, [startDraft]);

  const aiStatus = view.kind === "ready" ? view.state.ai?.status : undefined;
  const aiRunning = aiStatus === "queued" || aiStatus === "running";
  const busy = view.kind === "ready" && view.busy;
  const [polls, setPolls] = useState(0);
  useEffect(() => {
    if (!aiRunning || busy || polls >= MAX_POLLS) {
      return;
    }
    const timer = setTimeout(() => {
      setPolls((count) => count + 1);
      reloadQuietly(setView);
    }, POLL_MS);
    return (): void => {
      clearTimeout(timer);
    };
  }, [aiRunning, busy, polls]);

  // Live updates: when a story's status or someone's review changes this
  // page, reload. The message carries only ids and statuses; the reload
  // goes through loadDraft, so what shows still passes its access checks.
  // Without the channel the page still works, and shows changes on reload.
  useEffect(() => {
    let stopped = false;
    let subscription: Promise<{ unsubscribe: () => Promise<void> }> | null =
      null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reopens = 0;
    const reload = new LiveReload<MacroState>(
      () =>
        invoke("loadDraft").then((response) =>
          response.ok ? response.state : null,
        ),
      (state) => {
        if (stopped || !idle.current) {
          return false;
        }
        setView((current) =>
          current.kind === "ready" ? { ...current, state } : current,
        );
        return true;
      },
      () => idle.current,
    );
    live.current = reload;
    const close = (): void => {
      void subscription?.then(
        (open) => open.unsubscribe(),
        () => undefined,
      );
      subscription = null;
    };
    const open = (): void => {
      invoke("liveChannel").then(
        (response) => {
          if (stopped || !response.ok) {
            return;
          }
          const { channel, token } = response.live;
          subscription = realtime.subscribeGlobal(
            channel,
            (_change, error) => {
              if (error !== undefined) {
                console.error("The live channel failed", error);
                close();
                if (!stopped && reopens < MAX_REOPENS) {
                  reopens += 1;
                  open();
                }
                return;
              }
              clearTimeout(timer);
              timer = setTimeout(() => {
                reload.changed();
              }, LIVE_RELOAD_MS);
            },
            { token },
          );
          subscription.catch((error: unknown) => {
            console.error("Couldn't open the live channel", error);
          });
        },
        (error: unknown) => {
          console.error(error);
        },
      );
    };
    open();
    return (): void => {
      stopped = true;
      clearTimeout(timer);
      close();
      live.current = null;
    };
  }, []);

  const draft = (): void => {
    setPolls(0);
    run(() => invoke("draftThreats", {}));
  };
  const draftAnyway = (): void => {
    setPolls(0);
    run(() => invoke("draftThreats", { anyway: true }));
  };
  // Reviews, edits and adds carry the zone, so the accepted day is saved
  // as the reviewer saw it.
  const review = (request: ReviewRequest): void => {
    run(() => invoke("reviewThreat", { ...request, ...zoneRequest(timeZone) }));
  };
  const setTarget = (request: JiraTargetRequest): void => {
    run(() => invoke("setJiraTarget", request));
  };
  // Made stories get an Atlassian flag. From the card, its action opens
  // the stories map; the review switches to it by itself.
  const createStories = (): void => {
    run(() =>
      invoke("createStories", zoneRequest(timeZone)).then((response) => {
        if (response.ok) {
          storiesFlag(
            (response.created ?? []).map(({ key }) => key),
            mode === "macro"
              ? (): void => {
                  openReview({ focus: "stories" });
                }
              : null,
          );
        }
        return response;
      }),
    );
  };
  const recordReview = (): void => {
    run(() => invoke("recordReview", zoneRequest(timeZone)));
  };
  const checkChanged = (): void => {
    setPolls(0);
    run(() => invoke("checkChangedParts"));
  };
  const pickSection = (index: number): void => {
    setPolls(0);
    run(() => invoke("modelSection", { index }));
  };
  const edit = (request: EditRequest): void => {
    run(() => invoke("editThreat", { ...request, ...zoneRequest(timeZone) }));
  };
  const add = (request: AddThreatRequest): void => {
    run(() => invoke("addThreat", { ...request, ...zoneRequest(timeZone) }));
  };
  const openReview = (at: ReviewStart = {}): void => {
    // The modal loads this same resource; main.tsx sees the context and
    // renders the review. Changes made there reach this macro over the
    // live channel, and once more when the modal closes.
    new Modal({
      size: "max",
      context: { view: REVIEW_MODAL, ...at },
      onClose: (): void => {
        reloadQuietly(setView);
      },
    })
      .open()
      .catch((error: unknown) => {
        console.error("Couldn't open the review", error);
      });
  };

  // A Jira story's "Open the map on the design page" link asks Rebar to
  // open its threat here: a macro can't read its page's address, so the
  // request waits on the server for this person and page. Once loaded,
  // take it, check it names a threat on this page, and open the review.
  const linkTaken = useRef(false);
  const loadedThreats =
    view.kind === "ready" ? view.state.draft?.threats : null;
  useEffect(() => {
    if (!openLinked || linkTaken.current || loadedThreats == null) {
      return;
    }
    linkTaken.current = true;
    invoke("openedThreat").then(
      (response) => {
        const threatId = response.ok
          ? linkedThreat(response.threatId, loadedThreats)
          : null;
        if (threatId !== null) {
          openReview({ threatId });
        }
      },
      (error: unknown) => {
        console.error("Couldn't check for a threat to open", error);
      },
    );
  });

  const actions = {
    onDraft: draft,
    onReview: review,
    onEdit: edit,
    onAdd: add,
    onSetTarget: setTarget,
    onCreateStories: createStories,
    onRecordReview: recordReview,
    onPickSection: pickSection,
    onCheckChanged: checkChanged,
    onDraftAnyway: draftAnyway,
    onOpenReview: openReview,
  };

  if (mode === "review") {
    return view.kind === "ready" ? (
      <Review view={view} siteUrl={siteUrl} start={start} {...actions} />
    ) : (
      <main className="rebar full">
        <Status view={view} />
      </main>
    );
  }
  return (
    <main className="rebar">
      <article className="scorecard" aria-labelledby="scorecard-title">
        <header className="band">
          <Logo size={20} />
          <h2 id="scorecard-title" className="band-title">
            Rebar threat model
          </h2>
          {view.kind === "ready" && view.state.draft !== null ? (
            <DraftedLine
              draftedAt={view.state.draft.draftedAt}
              pageVersion={view.state.draft.pageVersion}
            />
          ) : null}
        </header>
        {view.kind === "ready" ? (
          <SummaryCard view={view} siteUrl={siteUrl} {...actions} />
        ) : (
          <div className="scorecard-body">
            <Status view={view} />
          </div>
        )}
      </article>
    </main>
  );
}

/**
 * The flag after Create stories, such as "3 stories created in Jira
 * project RD". A flag that fails only loses the flag: the notice and the
 * map still show the keys.
 *
 * @param keys The new stories' keys.
 * @param onOpen Opens the stories map, or null when it is already open.
 */
function storiesFlag(
  keys: readonly string[],
  onOpen: (() => void) | null,
): void {
  const title = flagTitle(keys);
  if (title === null) {
    return;
  }
  try {
    showFlag({
      id: `rebar-stories-${keys.join("-")}`,
      title,
      type: "success",
      isAutoDismiss: true,
      ...(onOpen === null
        ? {}
        : { actions: [{ text: "See the stories map", onClick: onOpen }] }),
    });
  } catch (error: unknown) {
    console.error("Couldn't show the stories flag", error);
  }
}

/** When the draft was made, kept current once a minute. */
function DraftedLine({
  draftedAt,
  pageVersion,
}: {
  draftedAt: string | undefined;
  pageVersion: number;
}): ReactElement {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 60_000);
    return (): void => {
      clearInterval(timer);
    };
  }, []);
  return (
    <p className="band-drafted">{draftedText(draftedAt, pageVersion, now)}</p>
  );
}

/** The view before it is ready: a spinner, or why it failed. */
function Status({
  view,
}: {
  view: Exclude<View, { kind: "ready" }>;
}): ReactElement {
  return view.kind === "loading" ? (
    <Spinner label="Unrolling the blueprints…" />
  ) : (
    <p className="error" role="alert">
      {view.message}
    </p>
  );
}

/** The loaded macro state and what the last action said. */
export type ReadyView = Extract<View, { kind: "ready" }>;

/** What the card and the review can ask the macro to do. */
export interface Actions {
  onDraft: () => void;
  onReview: (request: ReviewRequest) => void;
  onEdit: (request: EditRequest) => void;
  onAdd: (request: AddThreatRequest) => void;
  onSetTarget: (request: JiraTargetRequest) => void;
  onCreateStories: () => void;
  onRecordReview: () => void;
  onPickSection: (index: number) => void;
  onCheckChanged: () => void;
  onDraftAnyway: () => void;
  onOpenReview: (at?: ReviewStart) => void;
}

/**
 * Reloads the saved state without showing a spinner, for the AI pass
 * poll. A failed load leaves the view as it is, and so does one that
 * lands while the person's own action is running; the next poll retries.
 *
 * @param setView The view setter.
 */
function reloadQuietly(setView: Dispatch<SetStateAction<View>>): void {
  invoke("loadDraft").then(
    (response) => {
      if (response.ok) {
        setView((current) =>
          current.kind === "ready" && !current.busy
            ? { ...current, state: response.state }
            : current,
        );
      }
    },
    (error: unknown) => {
      console.error(error);
    },
  );
}
