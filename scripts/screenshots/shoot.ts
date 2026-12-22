// Renders each Rebar screen from the built bundles, with a fake Forge
// bridge, in headless Chromium, and saves a PNG per screen. No deploy,
// no site, no paid call. Run `npm run build` first, then:
//
//   node scripts/screenshots/shoot.ts private/screenshots after [name-prefix]
//
// A scenario with a `theme` gets Atlassian's own light or dark token CSS
// (the @atlaskit/tokens copy @forge/bridge ships), as the host would
// apply it; the rest use the CSS's light fallbacks.
//
// shortcut: fixtures are made up, so this shows layout and styling, not
// live data.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer as createHttpServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { chromium } from "playwright";
import { createServer as createViteServer } from "vite";
import type { Scenario } from "./fixtures";

const root = resolve(import.meta.dirname, "../..");
const [outDir = "private/screenshots", suffix = "after", only = ""] =
  process.argv.slice(2);

// The token themes the Forge host applies, from the copy @forge/bridge ships.
const tokens = createRequire(
  createRequire(join(root, "package.json")).resolve("@forge/bridge"),
);
const THEMES = ["light", "dark"]
  .map(
    (mode) =>
      (
        tokens(
          `@atlaskit/tokens/dist/cjs/artifacts/themes/atlassian-${mode}.js`,
        ) as { default: string }
      ).default,
  )
  .join("\n");

const vite = await createViteServer({
  root,
  logLevel: "error",
  server: { middlewareMode: true },
  appType: "custom",
});
const { SCENARIOS } = (await vite.ssrLoadModule(
  "/scripts/screenshots/fixtures.ts",
)) as { SCENARIOS: Scenario[] };
await vite.close();

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
};

// Serves static/<bundle>/build at /<bundle>/.
const server = createHttpServer((request, response) => {
  const path = normalize(
    decodeURIComponent(request.url ?? "/").split("?")[0] ?? "/",
  );
  const [, bundle = "", ...rest] = path.split("/");
  const file = join(
    root,
    "static",
    bundle,
    "build",
    rest.join("/") || "index.html",
  );
  readFile(file).then(
    (body) => {
      response.writeHead(200, {
        "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
      });
      response.end(body);
    },
    () => {
      response.writeHead(404);
      response.end();
    },
  );
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const address = server.address();
const port = typeof address === "object" && address !== null ? address.port : 0;

/** Runs in the page before its scripts: the fake `__bridge`. */
function installBridge(scenario: {
  moduleKey: string;
  modal?: { view: string; threatId?: string; focus?: string };
  responses: Record<string, unknown>;
}): void {
  const never = new Promise(() => undefined);
  (globalThis as unknown as { __bridge: unknown }).__bridge = {
    callBridge: (
      command: string,
      payload?: { functionKey?: string },
    ): Promise<unknown> => {
      if (command === "getContext") {
        return Promise.resolve({
          moduleKey: scenario.moduleKey,
          siteUrl: "https://example.atlassian.net",
          timezone: "America/Chicago",
          extension: { modal: scenario.modal, content: { id: "1" } },
        });
      }
      if (command === "invoke") {
        const answer = scenario.responses[payload?.functionKey ?? ""];
        if (answer === "pending") {
          return never;
        }
        return Promise.resolve(
          answer ?? { ok: false, message: "Not in the fixture." },
        );
      }
      if (command === "requestTeamworkGraph") {
        return Promise.resolve(
          scenario.responses.requestTeamworkGraph ?? {
            data: null,
            errors: [{ message: "Not in the fixture." }],
          },
        );
      }
      return Promise.resolve(undefined);
    },
  };
}

const browser = await chromium.launch();
// Playwright hides scrollbars in headless Chromium; a scrollbar press needs
// them drawn, so those scenarios get a browser that draws them.
const bars = SCENARIOS.some(
  ({ name, pressInside }) => pressInside !== undefined && name.startsWith(only),
)
  ? await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] })
  : null;
try {
  for (const scenario of SCENARIOS) {
    if (!scenario.name.startsWith(only)) {
      continue;
    }
    const page = await (
      scenario.pressInside !== undefined && bars !== null ? bars : browser
    ).newPage({
      viewport: { width: scenario.width, height: scenario.height },
    });
    page.on("pageerror", (error) => {
      console.error(`${scenario.name}: ${error.message}`);
    });
    await page.addInitScript(installBridge, {
      moduleKey: scenario.moduleKey,
      modal: scenario.modal,
      responses: scenario.responses,
    });
    await page.goto(`http://127.0.0.1:${String(port)}/${scenario.bundle}/`);
    if (scenario.theme !== undefined) {
      await page.emulateMedia({ colorScheme: scenario.theme });
      await page.evaluate((mode) => {
        document.documentElement.dataset.colorMode = mode;
        document.documentElement.dataset.theme = "light:light dark:dark";
      }, scenario.theme);
      await page.addStyleTag({ content: THEMES });
    }
    await page.waitForTimeout(800);
    for (const selector of scenario.click ?? []) {
      const target = page.locator(selector).first();
      if ((await target.count()) > 0) {
        await target.click();
        await page.waitForTimeout(200);
      }
    }
    if (scenario.keys !== undefined) {
      const target = page.locator(scenario.keys.focus).first();
      if ((await target.count()) > 0) {
        if (scenario.keys.keyboard === true) {
          // A key press first, so the browser counts the focus as the
          // keyboard's (:focus-visible), as a Tab would.
          await page.keyboard.press("Shift");
        }
        await target.evaluate((element: HTMLElement) => {
          element.focus({ preventScroll: true });
        });
        for (const key of scenario.keys.press) {
          await page.keyboard.press(key);
          await page.waitForTimeout(300);
        }
        await page.waitForTimeout(200);
        // The review scrolls the picked sentence in; scroll back to the top
        // so the band and its focus ring show whole.
        if (scenario.keys.keepScroll !== true) {
          await page.evaluate(() => {
            for (const element of document.querySelectorAll("*")) {
              element.scrollTop = 0;
            }
          });
        }
      }
    }
    if (scenario.pressInside !== undefined) {
      const selector = scenario.pressInside;
      // macOS draws overlay scrollbars, 0 px wide and not pressable; a
      // styled one is a classic scrollbar there. Screenshot script only, not the app.
      await page.addStyleTag({
        content: `${selector}::-webkit-scrollbar { width: 12px; } ${selector}::-webkit-scrollbar-thumb { background: #8590a2; border-radius: 6px; }`,
      });
      const target = page.locator(selector).first();
      if ((await target.count()) > 0) {
        await target.scrollIntoViewIfNeeded();
      }
      const box = await target.boundingBox();
      // The scrollbar's width (what the borders and content leave), the
      // border, and how far the list can scroll.
      const [bar, border, overflow] =
        box === null
          ? [0, 0, 0]
          : await target.evaluate((element: HTMLElement) => [
              element.offsetWidth -
                element.clientWidth -
                element.clientLeft * 2,
              element.clientLeft,
              element.scrollHeight - element.clientHeight,
            ]);
      // A real mouse press at x, y; logs what it hit and what is left.
      const pressAt = async (
        what: string,
        x: number,
        y: number,
      ): Promise<void> => {
        if ((await target.count()) === 0) {
          console.log(`${scenario.name}: ${what}: list already closed`);
          return;
        }
        const hit = await page.evaluate(
          ([px, py]) =>
            document.elementFromPoint(px ?? 0, py ?? 0)?.className ?? "none",
          [x, y],
        );
        await page.mouse.click(x, y);
        await page.waitForTimeout(300);
        const open = (await target.count()) > 0;
        const scrollTop = open
          ? await target.evaluate((element: HTMLElement) => element.scrollTop)
          : 0;
        const focus = await page.evaluate(
          () =>
            document.activeElement?.getAttribute("role") ??
            document.activeElement?.tagName ??
            "none",
        );
        console.log(
          `${scenario.name}: ${what} (scrollbar ${String(bar)} px, overflow ${String(overflow)} px) hit "${hit}", open after ${String(open)}, scrollTop ${String(scrollTop)}, focus on ${focus}`,
        );
      };
      if (box !== null && bar > 0) {
        // The track near the bottom, below the thumb.
        await pressAt(
          "scrollbar press",
          box.x + box.width - border - bar / 2,
          box.y + box.height - border - 12,
        );
      }
      if (box !== null) {
        // The list's own left padding, beside the middle row: not a row.
        await pressAt(
          "padding press",
          box.x + border + 2,
          box.y + box.height / 2,
        );
      }
    }
    const file = join(root, outDir, `${scenario.name}-${suffix}.png`);
    await page.screenshot({
      path: file,
      fullPage: true,
      animations: "disabled",
    });
    console.log(file);
    await page.close();
  }
} finally {
  await browser.close();
  await bars?.close();
  server.close();
}
