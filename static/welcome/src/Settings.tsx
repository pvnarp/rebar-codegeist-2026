import { makeInvoke } from "@forge/bridge";
import { useEffect, useState, type ReactElement } from "react";
import {
  SEVERITIES,
  type Definitions,
  type Settings as SiteSettings,
  type SettingsResponse,
} from "../../../src/api/types";
import { Logo } from "../../map/src/Logo";
import { Spinner } from "../../map/src/Spinner";

const invoke = makeInvoke<Definitions>();

const UNREACHABLE = "Something gave way. Reload the page and try again.";

/** The Jira admin page with Rebar's site defaults. */
export function Settings(): ReactElement {
  const [loaded, setLoaded] = useState<SettingsResponse | null>(null);
  useEffect(() => {
    invoke("loadSettings", { askAdmin: true }).then(
      setLoaded,
      (error: unknown) => {
        console.error("Couldn't load the settings", error);
        setLoaded({ ok: false, message: UNREACHABLE });
      },
    );
  }, []);
  return (
    <main className="rebar narrow">
      <header className="brand">
        <Logo size={24} />
        <h2>Rebar settings</h2>
      </header>
      <p className="muted">
        Defaults for every design page. A page that picks its own Jira project
        in the macro keeps it.
      </p>
      {loaded === null ? (
        <Spinner label="Fetching the settings…" />
      ) : loaded.ok ? (
        <SettingsForm settings={loaded.settings} canChange={loaded.canChange} />
      ) : (
        <p className="error" role="alert">
          {loaded.message}
        </p>
      )}
    </main>
  );
}

interface FormProps {
  settings: SiteSettings;
  canChange: boolean;
}

function SettingsForm({ settings, canChange }: FormProps): ReactElement {
  const [projectKey, setProjectKey] = useState(settings.projectKey ?? "");
  const [issueType, setIssueType] = useState(settings.issueType ?? "");
  const [minSeverity, setMinSeverity] = useState<string>(settings.minSeverity);
  const [showDismissed, setShowDismissed] = useState(settings.showDismissed);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    { ok: true } | { ok: false; message: string } | null
  >(null);

  const save = (): void => {
    setBusy(true);
    setResult(null);
    invoke("saveSettings", {
      projectKey,
      issueType,
      minSeverity,
      showDismissed,
    }).then(
      (response) => {
        setBusy(false);
        setResult(response.ok ? { ok: true } : response);
      },
      (error: unknown) => {
        console.error("Couldn't save the settings", error);
        setBusy(false);
        setResult({ ok: false, message: UNREACHABLE });
      },
    );
  };

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {!canChange && (
        <p className="note">Only Jira admins can change Rebar settings.</p>
      )}
      <fieldset className="stack-small" disabled={!canChange || busy}>
        <label className="field">
          Jira project
          <input
            value={projectKey}
            placeholder="None: each page picks its own"
            onChange={(event) => {
              setProjectKey(event.target.value);
            }}
          />
        </label>
        <label className="field">
          Story type
          <input
            value={issueType}
            placeholder="Automatic: Story, else Task"
            onChange={(event) => {
              setIssueType(event.target.value);
            }}
          />
        </label>
        <label className="field">
          Lowest severity that becomes a story
          <select
            value={minSeverity}
            onChange={(event) => {
              setMinSeverity(event.target.value);
            }}
          >
            {SEVERITIES.map((severity) => (
              <option key={severity} value={severity}>
                {severity}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={showDismissed}
            onChange={(event) => {
              setShowDismissed(event.target.checked);
            }}
          />
          Show dismissed threats by default
        </label>
        <div>
          <button className="primary" type="submit">
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </fieldset>
      {result?.ok === true && (
        <p className="notice" role="status">
          Saved.
        </p>
      )}
      {result?.ok === false && (
        <p className="error" role="alert">
          {result.message}
        </p>
      )}
    </form>
  );
}
