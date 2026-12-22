import { makeInvoke } from "@forge/bridge";
import { useEffect, useState, type ReactElement } from "react";
import type { Definitions, SectionsResponse } from "../../../src/api/types";
import { Spinner } from "./Spinner";

const invoke = makeInvoke<Definitions>();

const UNREACHABLE =
  "Rebar couldn't measure the page's sections. Reload to retry.";

interface Props {
  onPick: (index: number) => void;
}

/**
 * Asks which section of a long page to model, by its headings, when the
 * page has too many parts to draw at once.
 */
export function SectionPicker({ onPick }: Props): ReactElement {
  const [response, setResponse] = useState<SectionsResponse | null>(null);
  const [picked, setPicked] = useState(0);
  useEffect(() => {
    invoke("listSections").then(setResponse, (error: unknown) => {
      console.error(error);
      setResponse({ ok: false, message: UNREACHABLE });
    });
  }, []);

  if (response === null) {
    return <Spinner label="Measuring the page's sections…" />;
  }
  if (!response.ok) {
    return <p className="error">{response.message}</p>;
  }
  if (response.sections.length === 0) {
    return (
      <p className="muted">No sections. Add headings to split the page.</p>
    );
  }
  return (
    <form
      className="section-picker"
      onSubmit={(event) => {
        event.preventDefault();
        onPick(picked);
      }}
    >
      <label>
        Section to model{" "}
        <select
          value={picked}
          onChange={(event) => {
            setPicked(Number(event.target.value));
          }}
        >
          {response.sections.map(({ index, heading, sentences }) => (
            <option key={index} value={index}>
              {`${heading ?? "Before the first heading"} (${String(sentences)} sentences)`}
            </option>
          ))}
        </select>
      </label>{" "}
      <button type="submit">Model this section</button>
    </form>
  );
}
