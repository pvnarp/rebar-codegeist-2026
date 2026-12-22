import { sql } from "@forge/sql";
import { withSchema } from "./schema";
import { toSqlTime } from "./time";

/** How long a request to open a threat waits for the page to load. */
export const OPEN_REQUEST_MS = 10 * 60 * 1000;

/**
 * Keeps the threat a person asked to open from a Jira story, for the
 * macro on its page to open when that person next loads the page. One
 * request per person and page; a newer one replaces it. Requests older
 * than OPEN_REQUEST_MS, which no macro took, are deleted first.
 *
 * @param accountId The person, from the invocation context.
 * @param pageId The story's page, from Rebar's own story record.
 * @param threatId The story's threat, from the same record.
 * @param now The time of the request.
 */
export function saveOpenRequest(
  accountId: string,
  pageId: string,
  threatId: string,
  now: Date,
): Promise<void> {
  return withSchema(async () => {
    await sql
      .prepare("DELETE FROM open_request WHERE created_at < ?")
      .bindParams(toSqlTime(new Date(now.getTime() - OPEN_REQUEST_MS)))
      .execute();
    await sql
      .prepare(
        `INSERT INTO open_request (account_id, page_id, threat_id, created_at)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE threat_id = VALUES(threat_id),
           created_at = VALUES(created_at)`,
      )
      .bindParams(accountId, pageId, threatId, toSqlTime(now))
      .execute();
  });
}

/**
 * Takes the person's waiting request for a page, once: it is deleted
 * whether or not it is still fresh, and only a fresh one is returned.
 *
 * @param accountId The person, from the invocation context.
 * @param pageId The macro's page.
 * @param now The time of the load.
 * @returns The threat id, or null.
 */
export function takeOpenRequest(
  accountId: string,
  pageId: string,
  now: Date,
): Promise<string | null> {
  return withSchema(async () => {
    const result = await sql
      .prepare<{ threat_id: string }>(
        `SELECT threat_id FROM open_request
         WHERE account_id = ? AND page_id = ? AND created_at >= ?`,
      )
      .bindParams(
        accountId,
        pageId,
        toSqlTime(new Date(now.getTime() - OPEN_REQUEST_MS)),
      )
      .execute();
    await sql
      .prepare("DELETE FROM open_request WHERE account_id = ? AND page_id = ?")
      .bindParams(accountId, pageId)
      .execute();
    return result.rows[0]?.threat_id ?? null;
  });
}
