import { makeInvoke, router } from "@forge/bridge";
import { useEffect, useState, type ReactElement } from "react";
import { formatDay } from "../../../src/api/dates";
import {
  isAccepted,
  type Definitions,
  type StoryOrigin,
  type StoryResponse,
} from "../../../src/api/types";
import { Logo } from "./Logo";
import { threatLink } from "./review-model";
import { Spinner } from "./Spinner";
import { ThreatCard } from "./ThreatCard";

const invoke = makeInvoke<Definitions>();

const UNREACHABLE =
  "Rebar couldn't reach its server. Reload the page to try again.";

/** The panel never reviews; the review buttons need a handler all the same. */
const READ_ONLY = (): void => undefined;

/**
 * The Jira story panel: the threat the story was created for, as it
 * stands on its design page now, with links back to the page.
 */
export function StoryOriginPanel(): ReactElement {
  const [response, setResponse] = useState<StoryResponse | null>(null);

  useEffect(() => {
    invoke("loadStory").then(setResponse, (error: unknown) => {
      console.error(error);
      setResponse({ ok: false, message: UNREACHABLE });
    });
  }, []);

  return (
    <main className="rebar compact">
      <h2 className="visually-hidden">Why this story exists</h2>
      {response === null ? (
        <Spinner label="Finding the threat behind this story…" />
      ) : response.ok ? (
        <Origin origin={response.origin} />
      ) : (
        <p className="muted" role="status">
          {response.message}
        </p>
      )}
    </main>
  );
}

/**
 * What the panel shows for a story: where it came from, the threat, and a
 * link to the map on the design page. The accepted date is the day in
 * the accepter's saved zone, so every reader sees the story's date.
 */
export function Origin({ origin }: { origin: StoryOrigin }): ReactElement {
  const { threat, pageTitle, pageUrl } = origin;
  const { reviewedAt, reviewedZone } = threat.review;
  return (
    <>
      <p className="muted with-logo">
        <Logo size={16} />
        <span>
          Rebar created this story for a threat on{" "}
          <PageLink title={pageTitle} url={pageUrl} />
          {isAccepted(threat.review.status) && reviewedAt !== null
            ? `, accepted on ${formatDay(new Date(reviewedAt), reviewedZone)}.`
            : "."}
        </span>
      </p>
      <ThreatCard
        threat={threat}
        canEdit={false}
        busy={false}
        siteUrl={null}
        onReview={READ_ONLY}
      />
      {pageUrl === null ? null : (
        // A Jira panel can't open a Confluence modal, and a Confluence
        // macro can't read its page's address. So the link carries the
        // threat for people to see and share, and the click also asks
        // Rebar to open it: the macro on the page takes that request.
        <p>
          <PageLink
            title="Open the map on the design page"
            url={threatLink(pageUrl, threat.id)}
            before={openFromStory}
          />
        </p>
      )}
    </>
  );
}

/**
 * Asks the macro on the story's page to open its threat. A failure only
 * means the page opens without it, so it is logged, not shown.
 */
function openFromStory(): Promise<void> {
  return invoke("openFromStory").then(
    (response) => {
      if (!response.ok) {
        console.error("Rebar won't open the threat:", response.message);
      }
    },
    (error: unknown) => {
      console.error("Couldn't ask Rebar to open the threat", error);
    },
  );
}

function PageLink({
  title,
  url,
  before,
}: {
  title: string;
  url: string | null;
  /** Runs before the page opens. */
  before?: () => Promise<void>;
}): ReactElement {
  if (url === null) {
    return <strong>{title}</strong>;
  }
  return (
    <a
      href={url}
      onClick={(event) => {
        event.preventDefault();
        void (before?.() ?? Promise.resolve()).then(() =>
          router.open(url).catch((error: unknown) => {
            console.error("Couldn't open the page", error);
          }),
        );
      }}
    >
      {title}
    </a>
  );
}
