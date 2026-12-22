# Agent guide

Rules for people and agents are in [CONTRIBUTING.md](CONTRIBUTING.md). Setup, build and deploy steps are in [docs/setup.md](docs/setup.md).

## Working rules

The working rules live in [.kiro/steering/working-rules.md](.kiro/steering/working-rules.md). Read them first. Where they differ from anything else in this repo, they win. Rules 11 to 14 are never relaxed, and rule 15 sets who merges:

11. No secrets in any commit or file. The gitleaks pre-commit hook (.githooks/pre-commit) stays on and is never skipped (no --no-verify).
12. Every commit is authored as Pavan Aripakula with his GitHub noreply address, never an AI identity.
13. Never force-push, and never push directly to main.
14. Anything that spends money, such as Forge LLM billing, a paid Atlassian or Marketplace option, or a paid API, needs Pavan's yes first.
15. Crew opens, reviews and merges its own PRs without waiting for Pavan. Merge with `gh pr merge <number> --squash --delete-branch` once `npm run check` passes, the gitleaks hook ran clean, and the one review pass found nothing that breaks function, the demo, secrets or the gate. Then pull main, start the next milestone and keep going. Stop and ask Pavan only for the kept rules: spending money, a secret, a force-push or history rewrite, a direct push to main, or forge deploy to production. After each merged PR, record what went wrong and what to do differently through Crew learning. Do not add a new repo file for it.

## Also

- Work directly on the Mac.
- Before every commit, run `npm run check`. It must pass.
- Never edit a test just to make it pass.
- Commits are authored by the repo owner, with no generated-by lines or tool trailers.
- Deploy and install only to the development environment, and only inside a `with-forge` shell (`scripts/with-forge.sh`) the owner started. Never deploy to staging or production, never run `forge register`, and never print or store the Forge credentials.
