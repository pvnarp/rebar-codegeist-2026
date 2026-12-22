import { asApp, asUser, route } from "@forge/api";
import type { AdfNode } from "./adf-text";

/** The kinds of Confluence content the macro can sit on. */
export type ContentType = "page" | "blogpost";

/** The parts of a page that Rebar uses. */
export interface PageBody {
  title: string;
  version: number;
  doc: AdfNode;
}

/** A read failure with a message that can be shown to the user as is. */
export class PageReadError extends Error {
  override readonly name = "PageReadError";

  /** Confluence's HTTP status, when it refused the read. */
  readonly status: number | null;

  /**
   * @param message The message to show.
   * @param status Confluence's HTTP status, when it refused the read.
   */
  constructor(message: string, status: number | null = null) {
    super(message);
    this.status = status;
  }
}

const BAD_BODY = "The page body couldn't be read.";
const UNEXPECTED_SHAPE = "Confluence returned the page in an unexpected shape.";

const STATUS_MESSAGES: Record<number, string> = {
  401: "Rebar couldn't sign in to Confluence as you. Reload the page and try again.",
  403: "You don't have permission to read this page.",
  404: "This page couldn't be found. If it was just created, publish it first.",
};

/**
 * Reads a page or blog post as the current user, in Atlassian Document
 * Format, so Rebar never sees more than the user can.
 *
 * @param type Whether the content is a page or a blog post.
 * @param id The content id.
 * @returns The title, version number and parsed body.
 * @throws PageReadError when Confluence refuses the read or returns an
 *   unexpected body. Platform errors, such as a missing user consent, are
 *   passed through so Forge can handle them.
 */
export async function readPage(
  type: ContentType,
  id: string,
): Promise<PageBody> {
  const path =
    type === "blogpost"
      ? route`/wiki/api/v2/blogposts/${id}?body-format=atlas_doc_format`
      : route`/wiki/api/v2/pages/${id}?body-format=atlas_doc_format`;
  return parsePage(await getJson(path, `${type} ${id}`));
}

/**
 * Reads a page as the app, for the second look after an edit, which has
 * no user to read as. Only the page in the event is read, and only to
 * compare it with its saved threat model.
 *
 * @param id The page id.
 * @returns The title, version number and parsed body.
 * @throws PageReadError when Confluence refuses the read or returns an
 *   unexpected body.
 */
export async function readPageAsApp(id: string): Promise<PageBody> {
  return parsePage(
    await getJson(
      route`/wiki/api/v2/pages/${id}?body-format=atlas_doc_format`,
      `page ${id} as the app`,
      asApp(),
    ),
  );
}

/** What the current user may do with a page. */
export interface PageAccess {
  canEdit: boolean;
}

/**
 * Asks Confluence what the current user may do with a page or blog post.
 *
 * @param type Whether the content is a page or a blog post.
 * @param id The content id.
 * @returns Whether the user can edit it.
 * @throws PageReadError when the user can't read it or the reply is
 *   unexpected.
 */
export async function readAccess(
  type: ContentType,
  id: string,
): Promise<PageAccess> {
  const path =
    type === "blogpost"
      ? route`/wiki/api/v2/blogposts/${id}/operations`
      : route`/wiki/api/v2/pages/${id}/operations`;
  const data = (await getJson(path, `operations on ${type} ${id}`)) as {
    operations?: unknown;
  } | null;
  if (!Array.isArray(data?.operations)) {
    throw new PageReadError(UNEXPECTED_SHAPE);
  }
  return {
    canEdit: data.operations.some((entry: unknown) => {
      const { operation, targetType } =
        (entry as { operation?: unknown; targetType?: unknown } | null) ?? {};
      return operation === "update" && targetType === type;
    }),
  };
}

/** Where a page lives, for links back to it. */
export interface PageLocation {
  title: string;
  url: string;
}

/**
 * Reads a page or blog post's title and web address as the current user.
 *
 * @param type Whether the content is a page or a blog post.
 * @param id The content id.
 * @returns The title and full address, or null when Confluence doesn't
 *   give an address.
 * @throws PageReadError when the user can't read it.
 */
export async function readLocation(
  type: ContentType,
  id: string,
): Promise<PageLocation | null> {
  const path =
    type === "blogpost"
      ? route`/wiki/api/v2/blogposts/${id}`
      : route`/wiki/api/v2/pages/${id}`;
  const data = (await getJson(path, `${type} ${id}`)) as {
    title?: unknown;
    _links?: { base?: unknown; webui?: unknown };
  } | null;
  const base = data?._links?.base;
  const webui = data?._links?.webui;
  if (
    typeof data?.title !== "string" ||
    typeof base !== "string" ||
    typeof webui !== "string" ||
    !base.startsWith("https://") ||
    !webui.startsWith("/")
  ) {
    return null;
  }
  return { title: data.title, url: base + webui };
}

async function getJson(
  path: ReturnType<typeof route>,
  what: string,
  requester: Pick<ReturnType<typeof asUser>, "requestConfluence"> = asUser(),
): Promise<unknown> {
  const response = await requester.requestConfluence(path, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    console.error(`Reading ${what} failed with ${response.status}`);
    throw new PageReadError(
      STATUS_MESSAGES[response.status] ??
        "Confluence didn't return the page. Try again in a moment.",
      response.status,
    );
  }
  try {
    return await response.json();
  } catch (error) {
    console.error(`Reading ${what} returned a body that isn't JSON`, error);
    throw new PageReadError(BAD_BODY);
  }
}

/**
 * Validates a Confluence v2 page response and parses its ADF body.
 *
 * @param data The JSON response body.
 * @returns The page body.
 * @throws PageReadError when a field is missing or the body isn't ADF.
 */
export function parsePage(data: unknown): PageBody {
  const page = data as {
    title?: unknown;
    version?: { number?: unknown };
    body?: { atlas_doc_format?: { value?: unknown } };
  } | null;
  const title = page?.title;
  const version = page?.version?.number;
  const value = page?.body?.atlas_doc_format?.value;
  if (
    typeof title !== "string" ||
    typeof version !== "number" ||
    typeof value !== "string"
  ) {
    throw new PageReadError(UNEXPECTED_SHAPE);
  }
  let doc: unknown;
  try {
    doc = JSON.parse(value);
  } catch {
    throw new PageReadError(BAD_BODY);
  }
  if (!isAdfNode(doc)) {
    throw new PageReadError(BAD_BODY);
  }
  return { title, version, doc };
}

function isAdfNode(value: unknown): value is AdfNode {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { type?: unknown }).type === "string"
  );
}
