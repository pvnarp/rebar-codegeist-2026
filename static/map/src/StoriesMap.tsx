import { useMemo, useState, type ReactElement } from "react";
import type {
  MacroState,
  ReviewedThreat,
  SentenceSection,
} from "../../../src/api/types";
import { issueUrl } from "../../../src/jira/created-notice";
import { storyWhy } from "../../../src/jira/story-body";
import { JiraLink } from "./JiraLink";
import { placeThreats } from "./map";
import { sectionOf } from "./review-model";
import {
  hasPart,
  partChips,
  storyStats,
  storyStatus,
  trailStart,
} from "./stories-map";
import { STRIDE_WORDS } from "./summary";
import { ThreatMap } from "./ThreatMap";

interface Props {
  state: MacroState;
  sections: readonly SentenceSection[];
  siteUrl: string | null;
}

/**
 * The stories map, after Create stories: the map at full width with each
 * part's story keys in severity color, a dashed "Dismissed" and "N open";
 * threats with no part as chips under it; the three numbers; and one
 * threat's trail from the page sentence to its Jira story.
 */
export function StoriesMap({ state, sections, siteUrl }: Props): ReactElement {
  const { draft, model, sentences } = state;
  const threats = useMemo(() => draft?.threats ?? [], [draft]);
  const placed = useMemo(() => threats.filter(hasPart), [threats]);
  const loose = threats.filter((threat) => !hasPart(threat));
  const ready = model?.status === "ready" ? model.model : null;
  const chips = useMemo(
    () => partChips(placeThreats(ready, placed).nodeOf, placed),
    [ready, placed],
  );
  const stats = storyStats(threats);
  const [pickedId, setPickedId] = useState<string | null>(null);
  // Only a threat with a story has a trail; until one is picked, the worst.
  const startId = trailStart(threats);
  const picked =
    threats.find(({ id, story }) => id === pickedId && story !== null) ??
    threats.find(({ id }) => id === startId) ??
    null;

  return (
    <div className="stories-view">
      <section className="map-band stories-band" aria-label="Stories map">
        <ThreatMap
          model={model}
          threats={placed}
          pinned={[]}
          pickedThreatId={picked?.id ?? null}
          onPickSection={null}
          onPickThreat={setPickedId}
          aspect={2.8}
          chips={chips}
        />
      </section>
      {loose.length === 0 ? null : (
        <div className="loose">
          <p className="muted small">No part named</p>
          <ul className="loose-chips">
            {loose.map((threat) => (
              <li key={threat.id}>
                <LooseChip
                  threat={threat}
                  onPick={setPickedId}
                  picked={threat.id === picked?.id}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="stories-lower">
        <dl className="story-stats">
          <div>
            <dt>Stories created</dt>
            <dd>{stats.created}</dd>
          </div>
          <div>
            <dt>Dismissed with a reason</dt>
            <dd>{stats.dismissed}</dd>
          </div>
          <div>
            <dt>Still open</dt>
            <dd>{stats.open}</dd>
          </div>
        </dl>
        {picked === null ? null : (
          <Trail
            threat={picked}
            sentences={sentences}
            sections={sections}
            siteUrl={siteUrl}
          />
        )}
      </div>
    </div>
  );
}

/** A threat with no part, as a chip: its key, "Dismissed" or "Open". */
function LooseChip({
  threat,
  picked,
  onPick,
}: {
  threat: ReviewedThreat;
  picked: boolean;
  onPick: (id: string) => void;
}): ReactElement {
  const level = threat.severity.toLowerCase();
  if (threat.story !== null) {
    return (
      <button
        type="button"
        className={`loose-chip key sev-${level}${threat.severity === "Critical" ? " square" : ""}`}
        aria-pressed={picked}
        onClick={() => {
          onPick(threat.id);
        }}
      >
        <strong>{threat.story.key}</strong> {threat.title}
      </button>
    );
  }
  const dismissed = threat.review.status === "dismissed";
  return (
    <span className={`loose-chip ${dismissed ? "dismissed" : "open"}`}>
      <strong>{dismissed ? "Dismissed" : "Open"}</strong> {threat.title}
    </span>
  );
}

/**
 * One threat end to end: the page sentence behind it, the threat, and
 * its Jira story with the line on why it exists.
 */
function Trail({
  threat,
  sentences,
  sections,
  siteUrl,
}: {
  threat: ReviewedThreat;
  sentences: MacroState["sentences"];
  sections: readonly SentenceSection[];
  siteUrl: string | null;
}): ReactElement | null {
  const { story } = threat;
  if (story === null) {
    return null;
  }
  const sid = threat.source[0] ?? "";
  const quote =
    threat.quotes[0] ?? sentences.find((s) => s.sid === sid)?.text ?? "";
  const section = sectionOf(sid, sections);
  const level = threat.severity.toLowerCase();
  return (
    <section className="trail" aria-labelledby="trail-title">
      <h3 id="trail-title">One trail, end to end</h3>
      <ol className="trail-cards">
        <li className="trail-card">
          <p className="trail-kind">Page sentence</p>
          <blockquote className={`trail-quote quote-${level}`}>
            {quote}
          </blockquote>
          <p className="muted small">
            {sid}
            {section === null ? "" : ` in ${section}`}
          </p>
        </li>
        <li className="trail-card">
          <p className="trail-kind">Threat</p>
          <p className="card-tags">
            <span className={`sev-badge sev-${level}`}>{threat.severity}</span>
            <span className="tag">{STRIDE_WORDS[threat.stride]}</span>
          </p>
          <p className="card-title">{threat.title}</p>
          <p className="muted small">{threat.part}</p>
        </li>
        <li className="trail-card">
          <p className="trail-kind">Jira story</p>
          <p className="card-tags">
            <strong className="trail-key">
              {siteUrl === null ? (
                story.key
              ) : (
                <JiraLink href={issueUrl(siteUrl, story.key)}>
                  {story.key}
                </JiraLink>
              )}
            </strong>
            <span className={`tag status-${story.status}`}>
              {storyStatus(story)}
            </span>
          </p>
          <p className="trail-kind">Why this story exists</p>
          <p className="small">{storyWhy(threat)}</p>
        </li>
      </ol>
    </section>
  );
}
