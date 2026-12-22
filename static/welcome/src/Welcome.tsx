import { makeInvoke, router, view } from "@forge/bridge";
import { useEffect, useRef, useState, type ReactElement } from "react";
import type {
  Definitions,
  ProjectChoice,
  SampleChoice,
  SampleResponse,
  SpaceChoice,
  WelcomeResponse,
} from "../../../src/api/types";
import { MAX_PASTE, MAX_TITLE } from "../../../src/api/limits";
import { Logo } from "../../map/src/Logo";
import { Spinner } from "../../map/src/Spinner";
import { defaultProjectKey, defaultSpaceId, spaceLabel } from "./defaults";
import { EXAMPLE_DESIGN, EXAMPLE_TITLE, PASTE_GUIDE } from "./paste";
import {
  ArrowIcon,
  CrackIcon,
  InfoIcon,
  ReadIcon,
  SampleIcon,
  ShipIcon,
} from "./icons";
import { severityMix } from "./preview";
import { tabAfter } from "./tabs";

const invoke = makeInvoke<Definitions>();

const UNREACHABLE = "Something gave way. Reload the page and try again.";

const count = (n: number): string => n.toLocaleString("en-US");

/** The Confluence global page: pick a space, a sample, and a Jira project. */
export function Welcome(): ReactElement {
  const [loaded, setLoaded] = useState<WelcomeResponse | null>(null);
  const [siteUrl, setSiteUrl] = useState<string | null>(null);
  useEffect(() => {
    invoke("loadWelcome").then(setLoaded, (error: unknown) => {
      console.error("Couldn't load the welcome", error);
      setLoaded({ ok: false, message: UNREACHABLE });
    });
    view.getContext().then(
      (context) => {
        setSiteUrl(context.siteUrl);
      },
      (error: unknown) => {
        console.error("Couldn't read the site address", error);
      },
    );
  }, []);
  return (
    <main className="rebar welcome">
      <header className="hero">
        <div className="brand">
          <Logo size={40} />
          <h1>Welcome to Rebar</h1>
        </div>
        <p className="promise">
          Design page in, Jira stories out, in about a minute
        </p>
      </header>
      <HowItWorks />
      {loaded === null ? (
        <Spinner label="Surveying your spaces and projects…" />
      ) : loaded.ok ? (
        <SampleForm
          spaces={loaded.spaces}
          projects={loaded.projects}
          projectTrouble={loaded.projectTrouble}
          samples={loaded.samples}
          projectKey={loaded.settings.projectKey}
          recentProjectKey={loaded.recentProjectKey}
          siteUrl={siteUrl}
        />
      ) : (
        <p className="error" role="alert">
          {loaded.message}
        </p>
      )}
      <p className="muted">
        On your own pages: click <strong>Threat model</strong> under the title,
        or add the <strong>Rebar threat model</strong> macro.
      </p>
      <p className="info small">
        <InfoIcon />
        <span>
          Rebar asks to edit pages only as you: to create this page, and for{" "}
          <strong>Record review</strong>.
        </span>
      </p>
    </main>
  );
}

/** Rebar's three steps as one flow, left to right; stacked when narrow. */
function HowItWorks(): ReactElement {
  const steps = [
    {
      icon: <ReadIcon />,
      title: "Read the design",
      text: "Every sentence on the page.",
    },
    {
      icon: <CrackIcon />,
      title: "Draft the threats",
      text: "Each tied to the sentence behind it.",
    },
    {
      icon: <ShipIcon />,
      title: "Ship Jira stories",
      text: "One for each threat you accept.",
    },
  ];
  return (
    <ol className="how" aria-label="How Rebar works">
      {steps.map(({ icon, title, text }, index) => (
        <li key={title}>
          {icon}
          <span className="how-text">
            <strong>{title}</strong>
            <span className="muted">{text}</span>
          </span>
          {index < steps.length - 1 && (
            <span className="how-arrow">
              <ArrowIcon />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** A sample's title without the shared "Rebar sample: " start. */
function shortTitle(sample: SampleChoice): string {
  return sample.title.replace(/^Rebar sample: /, "");
}

/**
 * What the picked sample should turn up, from its stored answer key: no
 * draft and no AI pass run for it.
 */
function SamplePreview({ sample }: { sample: SampleChoice }): ReactElement {
  const { total, parts } = severityMix(sample.expected);
  return (
    <aside className="preview" aria-labelledby="preview-title">
      <div className="preview-head">
        <SampleIcon id={sample.id} />
        <span className="tag">{sample.tag}</span>
      </div>
      <h3 id="preview-title">{shortTitle(sample)}</h3>
      <p className="muted">{sample.summary}</p>
      <p className="preview-total">
        <strong>{total}</strong> {total === 1 ? "threat" : "threats"} expected
      </p>
      <ul className="mix" aria-label="By severity">
        {parts.map(({ severity, count }) => (
          <li key={severity}>
            <span className={`severity severity-${severity.toLowerCase()}`}>
              {severity}
            </span>{" "}
            {count}
          </li>
        ))}
      </ul>
      {sample.top.length > 0 && (
        <>
          <h4 id="preview-top">Top threats</h4>
          <ol className="top-threats" aria-labelledby="preview-top">
            {sample.top.map(({ title, severity, cite }) => (
              <li key={title}>
                <span className="top-title">
                  <span
                    className={`severity severity-${severity.toLowerCase()}`}
                  >
                    {severity}
                  </span>{" "}
                  <strong>{title}</strong>
                </span>
                <q className="quote small">{cite}</q>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="muted small">
        Expected, from the sample&apos;s answer key. Your draft can differ.
      </p>
    </aside>
  );
}

/**
 * Says why the project list is empty: Jira's refusal when it had one, or
 * a link to create a first project when the user truly has none.
 */
function NoProjects({
  trouble,
  siteUrl,
}: {
  trouble: string | null;
  siteUrl: string | null;
}): ReactElement | null {
  if (trouble !== null) {
    return (
      <p className="error small" role="alert">
        {trouble}
      </p>
    );
  }
  // shortcut: Atlassian documents no direct create-project address, so
  // this opens Jira and names the documented steps; link straight to the
  // create screen if Atlassian documents one.
  const jira = siteUrl === null ? null : `${siteUrl.replace(/\/+$/, "")}/jira`;
  return (
    <p className="muted small">
      No Jira projects yet.{" "}
      {jira !== null && (
        <a
          href={jira}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => {
            event.preventDefault();
            router.open(jira).catch((error: unknown) => {
              console.error("Couldn't open Jira", error);
            });
          }}
        >
          Create a Jira project
        </a>
      )}{" "}
      (Jira: <strong>Spaces</strong>, <strong>Create space</strong>), then
      reload.
    </p>
  );
}

type Tab = "sample" | "paste";

const TABS: readonly { id: Tab; label: string }[] = [
  { id: "sample", label: "Try a sample" },
  { id: "paste", label: "Paste your own" },
];

interface FormProps {
  spaces: SpaceChoice[];
  projects: ProjectChoice[];
  projectTrouble: string | null;
  samples: SampleChoice[];
  projectKey: string | null;
  recentProjectKey: string | null;
  siteUrl: string | null;
}

function SampleForm(props: FormProps): ReactElement {
  const { spaces, projects, samples } = props;
  const [spaceId, setSpaceId] = useState(defaultSpaceId(spaces));
  const [projectKey, setProjectKey] = useState(
    defaultProjectKey(projects, props.projectKey, props.recentProjectKey),
  );
  const [tab, setTab] = useState<Tab>("sample");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [sampleId, setSampleId] = useState(samples[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [opened, setOpened] = useState<{
    macro: boolean;
    drafted: boolean;
    aiSkipped: boolean;
  } | null>(null);

  if (spaces.length === 0) {
    return (
      <p className="note">
        No spaces yet. Create one or ask for access, then reload.
      </p>
    );
  }

  const open = (request: Promise<SampleResponse>): void => {
    setBusy(true);
    setMessage(null);
    request.then(
      (response) => {
        if (!response.ok) {
          setBusy(false);
          setMessage(response.message);
          return;
        }
        setOpened({
          macro: response.macro,
          drafted: response.drafted,
          aiSkipped: response.aiSkipped === true,
        });
        router.navigate(response.pageUrl).catch((error: unknown) => {
          console.error("Couldn't open the page", error);
          setBusy(false);
          setMessage(
            "The page was created, but Rebar couldn't open it. Find it in the space you picked.",
          );
        });
      },
      (error: unknown) => {
        console.error("Couldn't create the page", error);
        setBusy(false);
        setMessage(UNREACHABLE);
      },
    );
  };

  const picked = samples.find(({ id }) => id === sampleId) ?? samples[0];
  const showPreview = tab === "sample" && picked !== undefined;

  return (
    <div className={showPreview ? "welcome-grid" : "welcome-grid no-preview"}>
      <section className="stack-small area-where" aria-labelledby="where">
        <h3 id="where">Where it goes</h3>
        <label className="field">
          Space for the page
          <select
            value={spaceId}
            onChange={(event) => {
              setSpaceId(event.target.value);
            }}
          >
            {spaces.map((space) => (
              <option key={space.id} value={space.id}>
                {spaceLabel(space)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Jira project for its stories
          <select
            value={projectKey}
            onChange={(event) => {
              setProjectKey(event.target.value);
            }}
          >
            {projects.length === 0 && (
              <option value="">No Jira project yet</option>
            )}
            {projects.map((project) => (
              <option key={project.key} value={project.key}>
                {project.name} ({project.key})
              </option>
            ))}
          </select>
        </label>
        {projects.length === 0 && (
          <NoProjects trouble={props.projectTrouble} siteUrl={props.siteUrl} />
        )}
      </section>
      <div className="stack-small area-tabs">
        <div className="tabs" role="tablist" aria-label="Start from">
          {TABS.map(({ id, label }, index) => (
            <button
              key={id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              className="tab"
              onClick={() => {
                setTab(id);
              }}
              onKeyDown={(event) => {
                const next = tabAfter(index, event.key, TABS.length);
                const target = next === null ? undefined : TABS[next];
                if (next === null || target === undefined) {
                  return;
                }
                event.preventDefault();
                setTab(target.id);
                tabRefs.current[next]?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <form
          className="stack-small"
          role="tabpanel"
          id="panel-sample"
          aria-labelledby="tab-sample"
          hidden={tab !== "sample"}
          onSubmit={(event) => {
            event.preventDefault();
            open(invoke("createSamplePage", { spaceId, sampleId, projectKey }));
          }}
        >
          <fieldset className="stack-small">
            <legend className="visually-hidden">Sample design page</legend>
            <div className="choices">
              {samples.map((sample) => (
                <label key={sample.id} className="choice">
                  <input
                    type="radio"
                    name="sample"
                    value={sample.id}
                    checked={sampleId === sample.id}
                    onChange={() => {
                      setSampleId(sample.id);
                    }}
                  />
                  <SampleIcon id={sample.id} />
                  <span className="choice-text">
                    <span className="choice-title">
                      {shortTitle(sample)}{" "}
                      <span className="tag">{sample.tag}</span>
                    </span>
                    <span className="muted">{sample.summary}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <button className="primary cta" type="submit" disabled={busy}>
              {busy ? "Building the page…" : "Build the threat model"}
            </button>
          </div>
        </form>
        <form
          className="stack-small"
          role="tabpanel"
          id="panel-paste"
          aria-labelledby="tab-paste"
          hidden={tab !== "paste"}
          onSubmit={(event) => {
            event.preventDefault();
            open(
              invoke("createPastedPage", { spaceId, projectKey, title, text }),
            );
          }}
        >
          <fieldset className="stack-small">
            <legend className="visually-hidden">Your design</legend>
            <p className="muted">{PASTE_GUIDE}</p>
            <div>
              <button
                type="button"
                className="link"
                onClick={() => {
                  setText(EXAMPLE_DESIGN);
                  if (title.trim() === "") {
                    setTitle(EXAMPLE_TITLE);
                  }
                }}
              >
                Fill in an example
              </button>
            </div>
            <label className="field">
              Page title
              <input
                value={title}
                required
                maxLength={MAX_TITLE}
                onChange={(event) => {
                  setTitle(event.target.value);
                }}
              />
              <span className="muted small">
                Up to {count(MAX_TITLE)} characters.
              </span>
            </label>
            <label className="field">
              Design text
              <textarea
                value={text}
                rows={8}
                placeholder="Paste the design here. Leave a blank line between paragraphs."
                onChange={(event) => {
                  setText(event.target.value);
                }}
              />
              <span
                className={
                  text.length > MAX_PASTE ? "error small" : "muted small"
                }
              >
                {count(text.length)} of {count(MAX_PASTE)} characters.
              </span>
            </label>
          </fieldset>
          <div>
            <button type="submit" disabled={busy}>
              Make a page from my text
            </button>
          </div>
        </form>
      </div>
      {showPreview && (
        <div className="area-preview">
          <SamplePreview sample={picked} />
        </div>
      )}
      {opened !== null && (
        <p className="notice span-all" role="status">
          {opened.drafted && opened.aiSkipped ? (
            <>
              Opening the page. Its rule-pack threats are shown; the AI pass is
              skipped for today.
            </>
          ) : opened.drafted ? (
            <>Opening the page. The AI pass is drafting its threat model.</>
          ) : opened.macro ? (
            <>
              Opening the page. Click <strong>Draft threat model</strong> in the
              Rebar macro at the top.
            </>
          ) : (
            <>
              Opening the page. Click <strong>Threat model</strong> under its
              title to draft its threats.
            </>
          )}
        </p>
      )}
      {message !== null && (
        <p className="error span-all" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
