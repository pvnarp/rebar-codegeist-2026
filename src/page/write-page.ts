import { asUser, route } from "@forge/api";
import type { AdfNode } from "./adf-text";
import type { ContentType, PageBody } from "./read-page";
import { ConfluenceError } from "./sample-page";

const STATUS_MESSAGES: Record<number, string> = {
  401: "Rebar couldn't sign in to Confluence as you. Reload the page and try again.",
  403: "You can't edit this page, so Rebar couldn't record the review on it.",
  404: "This page couldn't be found. If it was just created, publish it first.",
};

/**
 * Publishes a new version of a page or blog post as the current user, so
 * Confluence's own permissions decide whether they may edit it. Needs
 * `write:page:confluence` for both (Confluence REST v2 OpenAPI, checked
 * 2026-12-09).
 *
 * @param type Whether the content is a page or a blog post.
 * @param id The content id.
 * @param page The version that was read: its title and number are kept,
 *   and the new version is that number plus one.
 * @param doc The new body.
 * @param message The version message.
 * @returns "saved", or "conflict" when Confluence answers 409, which it
 *   gives when the space needs approval before publishing and may give
 *   when the page changed since it was read.
 * @throws ConfluenceError with a plain message on any other refusal.
 */
export async function updatePage(
  type: ContentType,
  id: string,
  page: Pick<PageBody, "title" | "version">,
  doc: AdfNode,
  message: string,
): Promise<"saved" | "conflict"> {
  const path =
    type === "blogpost"
      ? route`/wiki/api/v2/blogposts/${id}`
      : route`/wiki/api/v2/pages/${id}`;
  const response = await asUser().requestConfluence(path, {
    method: "PUT",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      id,
      status: "current",
      title: page.title,
      body: { representation: "atlas_doc_format", value: JSON.stringify(doc) },
      version: { number: page.version + 1, message },
    }),
  });
  if (response.ok) {
    return "saved";
  }
  if (response.status === 409) {
    return "conflict";
  }
  const text = await response.text().catch(() => "");
  console.error(
    `Updating ${type} ${id} failed with ${response.status}: ${text}`,
  );
  throw new ConfluenceError(
    STATUS_MESSAGES[response.status] ??
      "Confluence didn't save the page. Try again in a moment.",
  );
}
