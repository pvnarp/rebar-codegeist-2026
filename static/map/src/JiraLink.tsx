import { router } from "@forge/bridge";
import { Fragment, type ReactElement, type ReactNode } from "react";
import {
  createdLine,
  createdParts,
  issueUrl,
  keysSearchUrl,
} from "../../../src/jira/created-notice";

/**
 * A link that opens in Jira in a new tab. Forge's router opens it, since
 * the app runs in a frame; the address, target and rel are there for
 * middle-click and screen readers.
 */
export function JiraLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}): ReactElement {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => {
        event.preventDefault();
        router.open(href).catch((error: unknown) => {
          console.error("Couldn't open Jira", error);
        });
      }}
    >
      {children}
    </a>
  );
}

/**
 * How an operation went. After Create stories, each new story's key
 * links to its issue, and past three a "View all" link opens them all in
 * one Jira search. Without the site address, it stays plain text.
 */
export function NoticeText({
  notice,
  created,
  siteUrl,
}: {
  notice: string;
  created: readonly { key: string }[] | null;
  siteUrl: string | null;
}): ReactElement {
  const keys = (created ?? []).map(({ key }) => key);
  const line = createdLine(keys);
  if (siteUrl === null || keys.length === 0 || !notice.startsWith(line)) {
    return <>{notice}</>;
  }
  const { lead, shown, more } = createdParts(keys);
  return (
    <>
      {lead}
      {shown.map((key, i) => (
        <Fragment key={key}>
          {i > 0 ? ", " : null}
          <JiraLink href={issueUrl(siteUrl, key)}>{key}</JiraLink>
        </Fragment>
      ))}
      .
      {more > 0 ? (
        <>
          {" "}
          <JiraLink href={keysSearchUrl(siteUrl, keys)}>
            View all {keys.length} in Jira
          </JiraLink>
        </>
      ) : null}
      {notice.slice(line.length)}
    </>
  );
}
