import { view } from "@forge/bridge";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App, REVIEW_MODAL, type ReviewStart } from "./App";
import { StoryOriginPanel } from "./StoryOriginPanel";
import "./styles.css";

const root = document.getElementById("root");
if (root === null) {
  throw new Error("The page has no #root element");
}

const FALLBACK =
  "Rebar didn't get off the ground. Reload the page to try again.";

/** The Jira story panel's module key; every other module shows the macro. */
const STORY_PANEL = "rebar-story";

/** The page menu action's module key: it opens the macro and drafts. */
const PAGE_ACTION = "rebar-page-action";

/** The macro's module key: it opens a threat a Jira story asked for. */
const MACRO = "rebar-threat-model";

const render = (
  moduleKey: string,
  review: boolean,
  start: ReviewStart,
): void => {
  createRoot(root, {
    onUncaughtError: (error, info): void => {
      console.error("Couldn't render Rebar", error, info.componentStack);
      root.textContent = FALLBACK;
    },
  }).render(
    <StrictMode>
      {moduleKey === STORY_PANEL ? (
        <StoryOriginPanel />
      ) : (
        <App
          mode={review ? "review" : "macro"}
          startDraft={!review && moduleKey === PAGE_ACTION}
          start={start}
          openLinked={!review && moduleKey === MACRO}
        />
      )}
    </StrictMode>,
  );
};

// Without the theme the CSS falls back to light colors, so still render.
const theme = view.theme.enable().catch((error: unknown) => {
  console.error("Couldn't load the Atlassian theme", error);
});
// The full-screen review is this resource opened in a modal, marked by
// the context the macro passed (extension.modal).
const where = view.getContext().then(
  (context) => {
    const modal = context.extension.modal as
      { view?: unknown; threatId?: unknown; focus?: unknown } | undefined;
    const start: ReviewStart = {};
    if (typeof modal?.threatId === "string") {
      start.threatId = modal.threatId;
    }
    if (modal?.focus === "map" || modal?.focus === "stories") {
      start.focus = modal.focus;
    }
    return {
      moduleKey: context.moduleKey,
      review: modal?.view === REVIEW_MODAL,
      start,
    };
  },
  (error: unknown) => {
    console.error("Couldn't read which module this is", error);
    return null;
  },
);
void Promise.all([theme, where]).then(([, found]) => {
  if (found === null) {
    root.textContent = FALLBACK;
    return;
  }
  render(found.moduleKey, found.review, found.start);
});
