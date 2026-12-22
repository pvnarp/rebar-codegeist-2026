/**
 * A link to a story by its issue id, so it still opens after the story
 * moves to another project and gets a new key. It opens Jira's search on
 * `id = <id>`, because Jira's issue page takes only a key.
 *
 * @param siteUrl The site address.
 * @param issueId The Jira issue id.
 * @returns The address.
 */
export function storyUrl(siteUrl: string, issueId: string): string {
  return `${siteUrl}/issues/?jql=${encodeURIComponent(`id = ${issueId}`)}`;
}

/**
 * A link to a Jira project, where people can create a story Jira refused
 * from Rebar by hand.
 *
 * @param siteUrl The site address.
 * @param projectKey The project key.
 * @returns The address.
 */
export function projectUrl(siteUrl: string, projectKey: string): string {
  return `${siteUrl}/browse/${encodeURIComponent(projectKey)}`;
}
