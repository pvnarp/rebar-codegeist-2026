import { router } from "@forge/bridge";
import { useState, type ReactElement } from "react";
import type {
  EditRequest,
  ReviewRequest,
  ReviewedThreat,
  StatusCategory,
  Stride,
} from "../../../src/api/types";
import { storyUrl } from "./links";
import { DISMISS_LABELS, ReviewControls } from "./ReviewControls";
import { STRIDE_WORDS } from "./summary";
import { EditThreatForm } from "./ThreatForm";

/** How each Jira status category reads until Jira names the status. */
const STATUS_LABELS: Record<StatusCategory, string> = {
  new: "To Do",
  indeterminate: "In Progress",
  done: "Done",
};

/** The question each STRIDE category asks, shown on hover. */
const STRIDE_QUESTIONS: Record<Stride, string> = {
  S: "Spoofing: can someone pretend to be someone or something else?",
  T: "Tampering: can someone change data they shouldn't?",
  R: "Repudiation: can someone deny what they did?",
  I: "Information disclosure: can data reach someone who shouldn't see it?",
  D: "Denial of service: can someone stop it working for others?",
  E: "Elevation of privilege: can someone do more than they're allowed?",
};

interface Props {
  threat: ReviewedThreat;
  canEdit: boolean;
  busy: boolean;
  /** The site address, for links to stories; null until it's known. */
  siteUrl: string | null;
  /** Whether this threat is picked, so the page text highlights its source. */
  selected?: boolean;
  /**
   * Picks this threat, or clears the pick when it is already picked. Without
   * it, as in the Jira panel, the card has no page text to point at.
   */
  onSelect?: () => void;
  onReview: (request: ReviewRequest) => void;
  /** Saves new text for the threat; without it the card can't be edited. */
  onEdit?: (request: EditRequest) => void;
}

/**
 * One threat: title, STRIDE letter, severity, source quotes, review status
 * and, for people who can edit the page, the review buttons.
 */
export function ThreatCard({
  threat,
  canEdit,
  busy,
  siteUrl,
  selected = false,
  onSelect,
  onReview,
  onEdit,
}: Props): ReactElement {
  const [editing, setEditing] = useState(false);
  // A dismissed threat is reopened first; one with a story changes in Jira.
  const editable =
    canEdit &&
    onEdit !== undefined &&
    threat.review.status !== "dismissed" &&
    threat.story === null;
  if (editing && editable) {
    return (
      <article className={`card status-${threat.review.status} selected`}>
        <EditThreatForm
          text={threat}
          busy={busy}
          onSave={(text) => {
            setEditing(false);
            onEdit({ threatId: threat.id, ...text });
          }}
          onCancel={() => {
            setEditing(false);
          }}
        />
      </article>
    );
  }
  return (
    <article
      className={`card status-${threat.review.status}${selected ? " selected" : ""}`}
    >
      <div className="card-tags">
        <span className="stride" title={STRIDE_QUESTIONS[threat.stride]}>
          {STRIDE_WORDS[threat.stride]}
        </span>
        {threat.origin === "ai" ? (
          <span
            className="origin"
            title="Drafted by the AI pass; check it before you accept it"
          >
            AI draft
          </span>
        ) : threat.origin === "person" ? (
          <span className="origin" title="Added by a reviewer">
            Added
          </span>
        ) : (
          <span className="origin" title="Found by Rebar's rule pack">
            Rule pack
          </span>
        )}
        <span className={`sev-badge sev-${threat.severity.toLowerCase()}`}>
          {threat.severity}
        </span>
      </div>
      <h3 className="card-title">{threat.title}</h3>
      <p className="part">
        {threat.part} · <span className="status">{statusLabel(threat)}</span>
        {threat.current ? null : (
          <span className="stale"> · Not found in the latest draft</span>
        )}
        {threat.story === null ? null : (
          <>
            {" · Story "}
            <StoryLink
              issueId={threat.story.id}
              issueKey={threat.story.key}
              siteUrl={siteUrl}
            />{" "}
            <span className={`story-status story-${threat.story.status}`}>
              {threat.story.statusName ?? STATUS_LABELS[threat.story.status]}
            </span>
          </>
        )}
      </p>
      {threat.source.map((sid, index) => (
        <blockquote key={sid} className="quote">
          {threat.quotes[index]}
        </blockquote>
      ))}
      {onSelect === undefined ? null : (
        <button
          type="button"
          className="link-button"
          aria-pressed={selected}
          onClick={onSelect}
        >
          {selected ? "Hide in page text" : "Show in page text"}
        </button>
      )}
      <details>
        <summary>Why, and the fix</summary>
        <dl>
          <dt>Likelihood: {threat.likelihood.level}</dt>
          <dd>{threat.likelihood.why}</dd>
          <dt>Impact: {threat.impact.level}</dt>
          <dd>{threat.impact.why}</dd>
        </dl>
        <ol className="story">
          {threat.attackStory.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p>
          <strong>Fix:</strong> {threat.mitigation}
        </p>
        <ul className="criteria">
          {threat.acceptanceCriteria.map((criterion) => (
            <li key={criterion}>{criterion}</li>
          ))}
        </ul>
      </details>
      {canEdit ? (
        <ReviewControls threat={threat} busy={busy} onReview={onReview} />
      ) : null}
      {editable ? (
        <button
          type="button"
          className="link-button"
          disabled={busy}
          onClick={() => {
            setEditing(true);
          }}
        >
          Edit
        </button>
      ) : null}
    </article>
  );
}

interface StoryLinkProps {
  issueId: string;
  issueKey: string;
  siteUrl: string | null;
}

/**
 * The key of a threat's story, linked to the issue by its id once the
 * site is known, so the link still works after the story moves project.
 */
function StoryLink({
  issueId,
  issueKey,
  siteUrl,
}: StoryLinkProps): ReactElement {
  if (siteUrl === null) {
    return <span>{issueKey}</span>;
  }
  const url = storyUrl(siteUrl, issueId);
  return (
    <a
      href={url}
      onClick={(event) => {
        event.preventDefault();
        router.open(url).catch((error: unknown) => {
          console.error("Couldn't open the story", error);
        });
      }}
    >
      {issueKey}
    </a>
  );
}

function statusLabel({ review }: ReviewedThreat): string {
  switch (review.status) {
    case "draft":
      return "Draft";
    case "accepted":
      return "Accepted";
    case "edited":
      return "Accepted, edited";
    case "dismissed":
      return review.dismissReason === null
        ? "Dismissed"
        : `Dismissed: ${DISMISS_LABELS[review.dismissReason]}`;
  }
}
