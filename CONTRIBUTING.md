# Contributing

## Environment

- Work directly on the Mac. The working rules in [.kiro/steering/working-rules.md](.kiro/steering/working-rules.md) come first. Setup is in [docs/setup.md](docs/setup.md).
- Use current stable versions of frameworks and dependencies. Package versions are pinned exactly in `package.json`, and the Forge CLI version in the setup steps. Bump them on purpose.

## Commits

- One logical change per commit.
- Subject in the imperative, sentence case, under 60 characters, no trailing period: `Add drift check for edited pages`.
- Add a body only when the reason isn't clear from the diff. Wrap at 72 characters.
- No generated-by lines or tool trailers.

## Branches

- `main` is always in a working state.
- Work on short-lived branches named for the change (`drift-check`). Rebase before merging; no merge commits.

## Files and folders

- Each folder has one job. If a new file doesn't fit an existing folder, rethink the layout before adding one.
- No placeholder, empty, backup or "old" files. Delete instead of archiving; git keeps the history.
- A fact lives in one place. Other places link to it.

## Docs

- The README covers what Rebar is, how to try it, and where things are. Nothing else.
- A change in behavior updates the docs in the same commit.
- A change to the runtime dependencies updates [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) in the same pull request.
- Docs describe the current state. Decisions and their reasons go in [docs/decisions.md](docs/decisions.md).

## Secrets and privacy

- Never commit secrets, tokens or Forge credentials, and never write them to a file. Forge credentials are typed at the `scripts/with-forge.sh` prompts and live only in the command it starts. Settings the app needs at runtime go in Forge environment variables (`forge variables set --encrypt`).
- The gitleaks pre-commit hook in `.githooks/` scans staged changes for secrets on every commit. Turn it on with `git config core.hooksPath .githooks`, and never skip it.
- No employer, customer or personal names, email addresses, site URLs or internal links. Sample data is made up.
