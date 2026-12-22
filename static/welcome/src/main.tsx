import { view } from "@forge/bridge";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../map/src/styles.css";
import { Settings } from "./Settings";
import { Welcome } from "./Welcome";

const root = document.getElementById("root");
if (root === null) {
  throw new Error("The page has no #root element");
}

const FALLBACK =
  "Rebar didn't get off the ground. Reload the page to try again.";

/** The Jira settings page's module key; the other module is the welcome. */
const SETTINGS = "rebar-settings";

const render = (moduleKey: string): void => {
  createRoot(root, {
    onUncaughtError: (error, info): void => {
      console.error("Couldn't render Rebar", error, info.componentStack);
      root.textContent = FALLBACK;
    },
  }).render(
    <StrictMode>
      {moduleKey === SETTINGS ? <Settings /> : <Welcome />}
    </StrictMode>,
  );
};

// Without the theme the CSS falls back to light colors, so still render.
const theme = view.theme.enable().catch((error: unknown) => {
  console.error("Couldn't load the Atlassian theme", error);
});
const moduleKey = view.getContext().then(
  (context) => context.moduleKey,
  (error: unknown) => {
    console.error("Couldn't read which module this is", error);
    return null;
  },
);
void Promise.all([theme, moduleKey]).then(([, key]) => {
  if (key === null) {
    root.textContent = FALLBACK;
    return;
  }
  render(key);
});
