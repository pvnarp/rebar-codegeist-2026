import { sql } from "@forge/sql";
import { withSchema } from "./schema";

/** The page and threat a story was created for. */
export interface StorySource {
  pageId: string;
  threatId: string;
}

/**
 * Finds the page and threat a Jira issue was created for.
 *
 * @param issueId The Jira issue id.
 * @returns The page and threat, or null when the issue isn't a Rebar story.
 */
export function findStory(issueId: string): Promise<StorySource | null> {
  return withSchema(async () => {
    const result = await sql
      .prepare<{ page_id: string; threat_id: string }>(
        "SELECT page_id, threat_id FROM story WHERE issue_id = ? LIMIT 1",
      )
      .bindParams(issueId)
      .execute();
    const row = result.rows[0];
    return row === undefined
      ? null
      : { pageId: row.page_id, threatId: row.threat_id };
  });
}
