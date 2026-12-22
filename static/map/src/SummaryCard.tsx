import { makeInvoke, router } from "@forge/bridge";
import { useEffect, useMemo, useState, type ReactElement } from "react";
import type {
  Definitions,
  RedraftPreview,
  ReviewedThreat,
  SentenceSection,
} from "../../../src/api/types";
import type { Actions, ReadyView } from "./App";
import { NoticeText } from "./JiraLink";
import { placeThreats } from "./map";
import { confirmButtonLabel, confirmText, REDRAFT_LABEL } from "./redraft";
import {
  busiestPart,
  footerFacts,
  headline,
  reviewedLine,
  scoreBlocks,
  sentenceLine,
  worstOpenThreat,
} from "./scorecard";
import { SecondLookBanner, SecondLookLine } from "./SecondLook";
import { SectionPicker } from "./SectionPicker";
import { draftSteps, elapsedText, noRisksText } from "./steps";
import { JiraTargetForm, RefusedList, storiesToCreate } from "./StoriesPanel";
import { aiNote, severityCounts, verdictText } from "./summary";

const invoke = makeInvoke<Definitions>();

interface Props extends Actions {
  view: ReadyView;
  siteUrl: string | null;
}

/**
 * Opens the Rebar welcome page, where people make a sample design page.
 * The welcome is the `rebar-welcome` global page.
 */
function openSample(): void {
  router
    .open({ target: "module", moduleKey: "rebar-welcome" })
    .catch((error: unknown) => {
      console.error("Couldn't open the welcome page", error);
    });
}

/**
 * The macro's scorecard body, under the header band: the count to
 * review and a block per threat on the left, the threat to fix first on
 * the right, and a footer of what the rule pack and the AI pass did. The
 * map and the rest are in the full-screen review.
 */
export function SummaryCard(props: Props): ReactElement {
  const { view, siteUrl } = props;
  const { state, busy, message, notice, notDesign, refused, created } = view;
  const { draft, canEdit } = state;
  return (
    <>
      {message === null ? null : (
        <p className="error" role="alert">
          {message}
        </p>
      )}
      {notice === null ? null : notDesign ? (
        <div className="notice" role="status">
          <p>{notice}</p>
          <button type="button" onClick={openSample}>
            Try a sample design page
          </button>{" "}
          {canEdit ? (
            <button type="button" disabled={busy} onClick={props.onDraftAnyway}>
              Draft anyway
            </button>
          ) : null}
        </div>
      ) : (
        <p className="notice" role="status">
          <NoticeText
            notice={notice}
            created={created ?? null}
            siteUrl={siteUrl}
          />
        </p>
      )}
      {refused === null ? null : (
        <RefusedList refused={refused} siteUrl={siteUrl} />
      )}
      {draft === null ? (
        <div className="score-empty">
          <p className="muted">
            {canEdit
              ? "Nothing drafted yet."
              : "No threat model yet. Ask a page editor to draft one."}
          </p>
          {canEdit ? (
            <button
              type="button"
              className="primary cta"
              disabled={busy}
              onClick={props.onDraft}
            >
              Draft threat model
            </button>
          ) : null}
        </div>
      ) : (
        <Scorecard {...props} />
      )}
    </>
  );
}

/**
 * The page's sections by sentence id, read once per drafted version, so
 * the quote can say where it is. Empty until known, or when the page
 * changed since the draft.
 */
function useSections(version: number | null): SentenceSection[] {
  const [sections, setSections] = useState<SentenceSection[]>([]);
  useEffect(() => {
    if (version === null) {
      return undefined;
    }
    let stopped = false;
    invoke("sentenceSections").then(
      (response) => {
        if (!stopped && response.ok) {
          setSections(response.sections);
        }
      },
      (error: unknown) => {
        console.error("Couldn't read the page sections", error);
      },
    );
    return (): void => {
      stopped = true;
    };
  }, [version]);
  return sections;
}

function Scorecard({
  view,
  onDraft,
  onSetTarget,
  onCreateStories,
  onRecordReview,
  onCheckChanged,
  onPickSection,
  onOpenReview,
}: Props): ReactElement | null {
  const { state, busy } = view;
  const { draft, ai, model, secondLook, jira, canEdit, sentences } = state;
  const { secondLookStatus } = state;
  const [settingTarget, setSettingTarget] = useState(false);
  // The redraft confirm: checking the AI runs, or the check's answer
  // (null when it failed).
  const [confirming, setConfirming] = useState<
    "checking" | { preview: RedraftPreview | null } | null
  >(null);
  const threats = useMemo(() => draft?.threats ?? [], [draft]);
  const placement = useMemo(
    () => placeThreats(model?.status === "ready" ? model.model : null, threats),
    [model, threats],
  );
  const sections = useSections(draft?.pageVersion ?? null);
  if (draft === null) {
    return null;
  }
  const partOf = (threat: ReviewedThreat): string => {
    const node = placement.nodeOf.get(threat.id);
    return (
      placement.components.find(({ id }) => id === node)?.name ?? threat.part
    );
  };
  const top = headline(threats, jira);
  const worst = worstOpenThreat(threats);
  const busiest = busiestPart(threats, partOf);
  const waiting = storiesToCreate(draft);
  const note = aiNote(ai);
  const drafting = ai?.status === "queued" || ai?.status === "running";
  const nothingReviewed = threats.every(
    ({ review, current }) => !current || review.status === "draft",
  );
  const toReview = top.kind === "open" ? top.count : 0;
  const askRedraft = (): void => {
    setConfirming("checking");
    const answer = (preview: RedraftPreview | null): void => {
      setConfirming((current) =>
        current === "checking" ? { preview } : current,
      );
    };
    invoke("redraftPreview").then(
      (response) => {
        answer(response.ok ? response.preview : null);
      },
      (error: unknown) => {
        console.error("Couldn't check the redraft", error);
        answer(null);
      },
    );
  };
  return (
    <div className="scorecard-body">
      <div className="score-grid">
        <div className="score-left">
          <p className="score-count" role="status">
            <span className="score-number">{top.count}</span>
            <span className="score-label">{top.label}</span>
          </p>
          <SeverityBlocks threats={threats} drafting={drafting} />
          <SeverityLegend threats={threats} />
          {busiest === null ? null : (
            <p className="small">
              <span className="muted">Most threats on one part: </span>
              <strong>{busiest.name}</strong> ({busiest.count})
            </p>
          )}
          {threats.length === 0 ? null : (
            <p className="small muted">{reviewedLine(threats)}</p>
          )}
        </div>
        <div className="score-right">
          {threats.length === 0 ? (
            <p className="verdict">
              {drafting
                ? "The rule pack found nothing. AI threats appear here as they pass Rebar's checks."
                : noRisksText(sentences.length, draft.pageVersion, ai)}
            </p>
          ) : worst === null ? (
            <p className="verdict">
              Every threat has a decision.
              {waiting > 0
                ? ` ${String(waiting)} accepted ${waiting === 1 ? "threat has" : "threats have"} no story yet.`
                : ""}
            </p>
          ) : (
            <FixFirst
              threat={worst}
              line={sentenceLine(worst.source[0] ?? "", sections)}
              onOpen={() => {
                onOpenReview({ threatId: worst.id });
              }}
            />
          )}
          <div className="score-actions">
            <button
              type="button"
              className="primary cta"
              disabled={threats.length === 0}
              onClick={() => {
                // Open on the threat the card says to fix first; stepping
                // through the review still goes in page order.
                if (worst === null) {
                  onOpenReview();
                } else {
                  onOpenReview({ threatId: worst.id });
                }
              }}
            >
              {toReview > 0
                ? `Review ${String(toReview)} ${toReview === 1 ? "threat" : "threats"}`
                : "Open review"}
            </button>
            {canEdit ? (
              <>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy || (jira !== null && waiting === 0)}
                  title={
                    jira !== null && waiting === 0
                      ? "Accept a threat to make its story"
                      : undefined
                  }
                  onClick={() => {
                    if (jira === null) {
                      setSettingTarget(true);
                    } else {
                      onCreateStories();
                    }
                  }}
                >
                  {jira !== null && waiting > 0
                    ? `Create ${String(waiting)} ${waiting === 1 ? "story" : "stories"}`
                    : "Create stories"}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  aria-expanded={confirming !== null}
                  onClick={askRedraft}
                >
                  {REDRAFT_LABEL}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy || nothingReviewed}
                  title="Writes a Security review section onto this page, as you"
                  onClick={onRecordReview}
                >
                  Record review
                </button>
              </>
            ) : null}
          </div>
          {confirming === null || !canEdit ? null : (
            <div className="confirm-line" role="status">
              <span>
                {confirming === "checking"
                  ? "Checking AI runs left today…"
                  : confirmText(
                      threats,
                      model?.status === "ready",
                      confirming.preview,
                    )}
              </span>
              <span className="confirm-actions">
                <button
                  type="button"
                  disabled={busy || confirming === "checking"}
                  onClick={() => {
                    setConfirming(null);
                    onDraft();
                  }}
                >
                  {confirmButtonLabel(
                    confirming === "checking" ? null : confirming.preview,
                  )}
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setConfirming(null);
                  }}
                >
                  Cancel
                </button>
              </span>
            </div>
          )}
        </div>
      </div>
      <DraftSteps state={state} />
      {secondLook === null ? null : (
        <SecondLookBanner
          secondLook={secondLook}
          canEdit={canEdit}
          busy={busy}
          onCheck={onCheckChanged}
        />
      )}
      {secondLook !== null || secondLookStatus === undefined ? null : (
        <SecondLookLine look={secondLookStatus} />
      )}
      {model === null || model.status === "ready" ? null : (
        <>
          <p className="note small">
            {model.message ?? "Rebar couldn't draw a map of this page."}
          </p>
          {model.status === "too_many" && canEdit && !busy ? (
            <SectionPicker onPick={onPickSection} />
          ) : null}
        </>
      )}
      {settingTarget && canEdit ? (
        <JiraTargetForm
          jira={jira}
          busy={busy}
          onSave={(request) => {
            setSettingTarget(false);
            onSetTarget(request);
          }}
          onCancel={() => {
            setSettingTarget(false);
          }}
        />
      ) : null}
      {draft.notes.map((text) => (
        <p key={text} className="note small">
          {text}
        </p>
      ))}
      {note === null ? null : <p className="note small">{note}</p>}
      <footer className="score-footer small">
        <ul className="facts" aria-label="How this draft was made">
          {footerFacts(threats, ai, jira).map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
        {jira !== null && canEdit ? (
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => {
              setSettingTarget(true);
            }}
          >
            Change project
          </button>
        ) : null}
      </footer>
      <Assumptions texts={model?.model.assumptions.map(({ text }) => text)} />
    </div>
  );
}

/** The worst open threat, its sentence, and where the sentence is. */
function FixFirst({
  threat,
  line,
  onOpen,
}: {
  threat: ReviewedThreat;
  line: string;
  onOpen: () => void;
}): ReactElement {
  const level = threat.severity.toLowerCase();
  const quote = threat.quotes[0] ?? "";
  return (
    <div className="fix-first">
      <p className="fix-first-head">
        <span className={`sev-badge sev-${level}`}>{threat.severity}</span>
        <span>Fix this first</span>
      </p>
      <h3 className="worst-title">
        <button type="button" className="title-button" onClick={onOpen}>
          {threat.title}
        </button>
      </h3>
      {quote === "" ? null : (
        <figure className={`worst-quote sev-edge-${level}`}>
          <blockquote>{quote}</blockquote>
          <figcaption className="small muted">{line}</figcaption>
        </figure>
      )}
    </div>
  );
}

/**
 * A block per threat, worst first, critical twice as wide; decided
 * threats are faded. While the AI pass runs, a dashed slot waits for its
 * threats. SVG widths, since Forge's CSP blocks inline styles. One text
 * alternative names the counts, so color is never the only cue.
 */
function SeverityBlocks({
  threats,
  drafting,
}: {
  threats: readonly ReviewedThreat[];
  drafting: boolean;
}): ReactElement {
  const { blocks, total } = scoreBlocks(threats);
  // The slot for AI threats still coming, in block units.
  const slot = drafting ? 4 : 0;
  const width = Math.max(1, total + (slot > 0 && total > 0 ? 0.5 : 0) + slot);
  return (
    <svg
      className="score-blocks"
      viewBox={`0 0 ${String(width)} 1`}
      preserveAspectRatio="none"
      role="img"
      aria-label={
        threats.length === 0
          ? drafting
            ? "No threats yet, AI drafting"
            : "No threats"
          : `${verdictText(threats)}${drafting ? " AI drafting more." : ""}`
      }
    >
      {blocks.map(({ id, severity, open, x, width: w }) => (
        <rect
          key={id}
          className={`block fill-sev-${severity.toLowerCase()}${open ? "" : " block-done"}`}
          x={x}
          y={0}
          width={w}
          height={1}
        />
      ))}
      {slot > 0 ? (
        <rect
          className="block-pending"
          x={width - slot}
          y={0}
          width={slot}
          height={1}
        />
      ) : null}
    </svg>
  );
}

/**
 * The 2x2 legend: each severity's mark, name and count of threats still
 * to review, so the counts add up to the headline. The total is only on
 * the "Reviewed so far" line.
 */
function SeverityLegend({
  threats,
}: {
  threats: readonly ReviewedThreat[];
}): ReactElement {
  const open = threats.filter(({ review }) => review.status === "draft");
  return (
    <ul className="sev-legend" aria-label="Threats to review by severity">
      {severityCounts(open).map(({ severity, count }) => (
        <li key={severity}>
          <span
            className={`sev-mark sev-mark-${severity.toLowerCase()}`}
            aria-hidden="true"
          />
          {severity} <strong>{count}</strong>
        </li>
      ))}
    </ul>
  );
}

/** What the page didn't say, behind a chip that opens it in place. */
function Assumptions({
  texts = [],
}: {
  texts?: string[] | undefined;
}): ReactElement | null {
  const [open, setOpen] = useState(false);
  if (texts.length === 0) {
    return null;
  }
  return (
    <section className="assumptions" aria-label="What the page didn't say">
      <button
        type="button"
        className="chip"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        {texts.length} {texts.length === 1 ? "assumption" : "assumptions"} the
        page didn&apos;t state
      </button>
      {open ? (
        <ul>
          {texts.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * The four steps while the AI pass runs: a check on each done step and a
 * spinner on the running one, with how long it has run.
 */
function DraftSteps({
  state,
}: {
  state: ReadyView["state"];
}): ReactElement | null {
  const steps = draftSteps(state.ai, state.model);
  const running = steps !== null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return (): void => {
      clearInterval(timer);
    };
  }, [running]);
  if (steps === null) {
    return null;
  }
  const elapsed = elapsedText(state.ai?.startedAt, now);
  return (
    <div className="drafting">
      <ol className="steps" aria-label="Drafting progress">
        {steps.map(({ label, state: step }) => (
          <li key={label} className={`step step-${step}`}>
            <span className="step-icon" aria-hidden="true">
              {step === "done" ? (
                <svg viewBox="0 0 16 16" width="16" height="16">
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
              ) : step === "doing" ? (
                <span className="spinner small-spinner" />
              ) : null}
            </span>
            {label}
            <span className="visually-hidden">
              {step === "done"
                ? ", done"
                : step === "doing"
                  ? ", working"
                  : ", waiting"}
            </span>
          </li>
        ))}
      </ol>
      <p className="muted small">
        {elapsed === null ? "" : `${elapsed}. `}AI threats appear when done.
      </p>
    </div>
  );
}
