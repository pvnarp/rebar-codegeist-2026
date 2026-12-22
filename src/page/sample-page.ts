import { randomUUID } from "node:crypto";
import { asUser, getAppContext, route, type Route } from "@forge/api";
import type { SpaceChoice } from "../api/types";
import type { AdfNode } from "./adf-text";

/** A Confluence refusal with a message that can be shown as is. */
export class ConfluenceError extends Error {
  override readonly name = "ConfluenceError";
}

/** The page Confluence created. */
export interface CreatedPage {
  id: string;
  url: string;
  /** Set when Confluence refused the body and the fallback was used. */
  fellBack?: true;
}

export { MAX_PASTE } from "../api/limits";

/** The Rebar macro's module key in manifest.yml. */
const MACRO_KEY = "rebar-threat-model";
const MACRO_TITLE = "Rebar threat model";

/** Most spaces the welcome lists: Confluence's largest page of spaces. */
export const MAX_SPACES = 250;

const SIGN_IN =
  "Rebar couldn't sign in to Confluence as you. Reload the page and try again.";
const TROUBLE = "Confluence didn't answer as expected. Try again in a moment.";

/**
 * Lists the current spaces the current user can see, by name, and marks
 * their own personal space so the welcome can start there.
 *
 * @param accountId The current user's Atlassian account id.
 * @returns Up to {@link MAX_SPACES} spaces, plus the user's personal
 *   space first when it is not among them.
 * @throws ConfluenceError when Confluence refuses or answers oddly.
 */
export async function listSpaces(accountId: string): Promise<SpaceChoice[]> {
  const spaces = await readSpaces(
    route`/wiki/api/v2/spaces?status=current&sort=name&limit=${String(MAX_SPACES)}`,
    accountId,
  );
  if (spaces.some(({ personal }) => personal === true)) {
    return spaces;
  }
  // shortcut: the personal space key is assumed to be "~" plus the account
  // id, as on accounts made since Atlassian moved to account ids. Older
  // "~username" keys are only found in the first list. If real users miss
  // their space, page through type=personal and match spaceOwnerId.
  const own = await readSpaces(
    route`/wiki/api/v2/spaces?keys=${`~${accountId}`}&type=personal&status=current`,
    accountId,
  ).catch(() => []);
  return [...own.filter(({ personal }) => personal === true), ...spaces];
}

async function readSpaces(
  path: Route,
  accountId: string,
): Promise<SpaceChoice[]> {
  const response = await asUser().requestConfluence(path, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    console.error(`Listing spaces failed with ${response.status}`);
    throw new ConfluenceError(response.status === 401 ? SIGN_IN : TROUBLE);
  }
  const data = (await response.json()) as { results?: unknown };
  const spaces: SpaceChoice[] = [];
  for (const space of Array.isArray(data.results) ? data.results : []) {
    const { id, key, name, type, spaceOwnerId, authorId } = (space ??
      {}) as Record<string, unknown>;
    if (
      typeof id === "string" &&
      typeof key === "string" &&
      typeof name === "string"
    ) {
      const personal =
        type === "personal" &&
        (spaceOwnerId === accountId || authorId === accountId);
      spaces.push(personal ? { id, key, name, personal } : { id, key, name });
    }
  }
  return spaces;
}

/**
 * Creates a published page as the current user, so Confluence's own
 * permissions decide whether they may add it to the space.
 *
 * @param spaceId The space id.
 * @param title The page title.
 * @param doc The page body, in Atlassian Document Format.
 * @param fallback A plainer body to try once if Confluence refuses `doc`
 *   itself, such as the same page without the Rebar macro.
 * @returns The new page's id and web address.
 * @throws ConfluenceError with a plain message when Confluence refuses.
 */
export async function createPage(
  spaceId: string,
  title: string,
  doc: AdfNode,
  fallback?: AdfNode,
): Promise<CreatedPage> {
  const response = await postPage(spaceId, title, doc);
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    console.error(`Creating a page failed with ${response.status}: ${text}`);
    if (
      fallback !== undefined &&
      response.status === 400 &&
      !ALREADY_EXISTS.test(text)
    ) {
      return {
        ...(await createPage(spaceId, title, fallback)),
        fellBack: true,
      };
    }
    throw new ConfluenceError(refusal(response.status, text, title));
  }
  const page = (await response.json()) as {
    id?: unknown;
    _links?: { base?: unknown; webui?: unknown };
  };
  const { base, webui } = page._links ?? {};
  if (
    typeof page.id !== "string" ||
    typeof base !== "string" ||
    typeof webui !== "string"
  ) {
    throw new ConfluenceError(
      "Confluence created the page but didn't say where. Look for it in the space.",
    );
  }
  await setFullWidth(page.id);
  return { id: page.id, url: base + webui };
}

/**
 * The page properties Confluence reads for a page's width, in the editor
 * and once published.
 *
 * shortcut: Confluence's own editor sets these keys; developer.atlassian
 * .com documents the content-properties endpoint but not these keys or
 * the "full-width" value. Not yet tried on a site; drop this if a site
 * shows a fixed-width page.
 */
export const FULL_WIDTH_KEYS = [
  "content-appearance-draft",
  "content-appearance-published",
] as const;

/**
 * Makes a new page full width, as the user, so the Rebar macro and its
 * map get the room. A refusal is logged and the page stays as it is:
 * the width never fails page creation.
 *
 * @param pageId The new page's id.
 */
async function setFullWidth(pageId: string): Promise<void> {
  for (const key of FULL_WIDTH_KEYS) {
    try {
      const response = await asUser().requestConfluence(
        route`/wiki/api/v2/pages/${pageId}/properties`,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ key, value: "full-width" }),
        },
      );
      if (!response.ok) {
        console.error(`Setting ${key} failed with ${response.status}`);
      }
    } catch (error) {
      console.error(`Setting ${key} failed`, error);
    }
  }
}

function postPage(
  spaceId: string,
  title: string,
  doc: AdfNode,
): ReturnType<ReturnType<typeof asUser>["requestConfluence"]> {
  return asUser().requestConfluence(route`/wiki/api/v2/pages`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      spaceId,
      status: "current",
      title,
      body: { representation: "atlas_doc_format", value: JSON.stringify(doc) },
    }),
  });
}

const ALREADY_EXISTS = /already exists/i;

function refusal(status: number, text: string, title: string): string {
  if (status === 400 && ALREADY_EXISTS.test(text)) {
    return `That space already has a page called "${title}". Open it there, or pick another space.`;
  }
  if (status === 403 || status === 404) {
    return "You can't add pages to that space. Pick another space, or ask a space admin for access.";
  }
  return status === 401 ? SIGN_IN : TROUBLE;
}

/**
 * The Rebar macro as a page node, keyed to the app and environment this
 * code runs in, so the same code works on development and production.
 *
 * shortcut: the node's shape follows how Confluence stores a Forge macro
 * in ADF; it was not copied from a hand-inserted macro on a site. Check it
 * against one before relying on it.
 *
 * @returns The extension node, or null when the app or environment id
 *   can't be read.
 */
export function rebarMacro(): AdfNode | null {
  let appId: unknown;
  let environmentId: unknown;
  try {
    const context = getAppContext();
    appId = context.appAri.appId;
    environmentId = context.environmentAri.environmentId;
  } catch (error) {
    console.error("Reading the app context failed", error);
    return null;
  }
  if (
    typeof appId !== "string" ||
    appId === "" ||
    typeof environmentId !== "string" ||
    environmentId === ""
  ) {
    return null;
  }
  const extensionKey = `${appId}/${environmentId}/static/${MACRO_KEY}`;
  const localId = randomUUID();
  return {
    type: "extension",
    attrs: {
      extensionType: "com.atlassian.ecosystem",
      extensionKey,
      parameters: {
        localId,
        extensionId: `ari:cloud:ecosystem::extension/${extensionKey}`,
        extensionTitle: MACRO_TITLE,
      },
      layout: "default",
      localId,
    },
  };
}

/**
 * A document with a node put first, leaving the rest as it was.
 *
 * @param doc The page body.
 * @param node The node to put at the top.
 * @returns A new document.
 */
export function withTopNode(doc: AdfNode, node: AdfNode): AdfNode {
  return { ...doc, content: [node, ...(doc.content ?? [])] };
}

/**
 * Turns pasted text into a page body: one paragraph per block of lines
 * between blank lines, with the line breaks inside a block kept.
 *
 * @param text The pasted text.
 * @returns The document, with no paragraphs when the text is blank.
 */
export function textToDoc(text: string): AdfNode {
  const paragraphs = text
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((block) =>
      block
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== ""),
    )
    .filter((lines) => lines.length > 0)
    .map((lines): AdfNode => ({
      type: "paragraph",
      content: lines.flatMap((line, i): AdfNode[] =>
        i === 0
          ? [{ type: "text", text: line }]
          : [{ type: "hardBreak" }, { type: "text", text: line }],
      ),
    }));
  return { type: "doc", version: 1, content: paragraphs } as AdfNode;
}
