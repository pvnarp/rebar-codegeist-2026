import { router } from "@forge/bridge";
import { useState, type ReactElement } from "react";
import {
  isAccepted,
  type JiraTarget,
  type JiraTargetRequest,
  type RefusedStories,
  type SavedDraft,
} from "../../../src/api/types";
import { projectUrl } from "./links";

/**
 * How many accepted threats have no story yet.
 *
 * @param draft The saved draft.
 * @returns The count.
 */
export function storiesToCreate(draft: SavedDraft): number {
  return draft.threats.filter(
    ({ review, story }) => isAccepted(review.status) && story === null,
  ).length;
}

interface FormProps {
  jira: JiraTarget | null;
  busy: boolean;
  onSave: (request: JiraTargetRequest) => void;
  onCancel: () => void;
}

/** Where the page's stories go: a Jira project and an optional epic. */
export function JiraTargetForm({
  jira,
  busy,
  onSave,
  onCancel,
}: FormProps): ReactElement {
  const [projectKey, setProjectKey] = useState(jira?.projectKey ?? "");
  const [epicKey, setEpicKey] = useState(jira?.epicKey ?? "");
  return (
    <form
      className="target"
      aria-label="Jira stories"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ projectKey, epicKey });
      }}
    >
      <label>
        Jira project
        <input
          value={projectKey}
          placeholder="SBX"
          disabled={busy}
          required
          onChange={(event) => {
            setProjectKey(event.target.value);
          }}
        />
      </label>
      <label>
        Epic (optional)
        <input
          value={epicKey}
          placeholder="SBX-4"
          disabled={busy}
          onChange={(event) => {
            setEpicKey(event.target.value);
          }}
        />
      </label>
      <button type="submit" className="primary" disabled={busy}>
        Save
      </button>
      <button type="button" disabled={busy} onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}

/**
 * The stories Jira refused on the last click, each with Jira's reason,
 * and a way to open the project and make them by hand.
 */
export function RefusedList({
  refused,
  siteUrl,
}: {
  refused: RefusedStories;
  siteUrl: string | null;
}): ReactElement {
  return (
    <section className="refused" aria-label="Stories Jira refused">
      <ul>
        {refused.stories.map(({ threatId, title, reason }) => (
          <li key={threatId}>
            <strong>{title}</strong>: {reason}
          </li>
        ))}
      </ul>
      {siteUrl === null ? null : (
        <button
          type="button"
          onClick={() => {
            router
              .open(projectUrl(siteUrl, refused.projectKey))
              .catch((error: unknown) => {
                console.error("Couldn't open Jira", error);
              });
          }}
        >
          Open in Jira
        </button>
      )}
    </section>
  );
}
