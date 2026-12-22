import type { ProjectChoice, SpaceChoice } from "../../../src/api/types";

/**
 * The space the welcome starts on: the user's own personal space, so a
 * sample page doesn't land in a shared space, else the first listed.
 *
 * @param spaces The spaces the user can see.
 * @returns The space id, or "" when there are none.
 */
export function defaultSpaceId(spaces: readonly SpaceChoice[]): string {
  return (
    spaces.find(({ personal }) => personal === true)?.id ?? spaces[0]?.id ?? ""
  );
}

/**
 * The Jira project the welcome starts on, the first of: the project the
 * site last used for Rebar stories; the first project with "Rebar" in its
 * name; the site setting; the only project. Each counts only when the
 * user can see that project. "No Jira project yet" ("") only when there
 * are no projects.
 *
 * @param projects The projects the user can see.
 * @param saved The project key in Rebar's site settings, if any.
 * @param recent The project the site last used for Rebar stories, if any.
 * @returns The project key, or "" for No Jira project yet.
 */
export function defaultProjectKey(
  projects: readonly ProjectChoice[],
  saved: string | null,
  recent: string | null = null,
): string {
  const seen = (key: string | null): key is string =>
    key !== null && projects.some((project) => project.key === key);
  if (seen(recent)) {
    return recent;
  }
  const named = projects.find(({ name }) => /rebar/i.test(name));
  if (named !== undefined) {
    return named.key;
  }
  if (seen(saved)) {
    return saved;
  }
  return projects[0]?.key ?? "";
}

/**
 * How a space reads in the list: a personal space by its owner's name,
 * since its key is a long account id.
 *
 * @param space The space.
 * @returns The option label.
 */
export function spaceLabel(space: SpaceChoice): string {
  return space.personal === true
    ? `${space.name} (your personal space)`
    : `${space.name} (${space.key})`;
}
