---
inclusion: always
---

# Working rules

Locked Dec 4, 2026 by Pavan (relaxed for speed, Codegeist due Dec 22, 2:00 PM CT):

1. Rebar runs directly on the Mac. No dev container.
2. Agents: Kiro Crew only. Builder workers run on the Claude Code harness with Opus on Pavan's Claude plan. The conductor and the review pass run on Kiro.
3. Review: one review pass per PR by Crew's reviewer agent. Add a Codex review only when a PR touches authentication, stored or transmitted data, or Forge permissions and scopes in manifest.yml. Fix only what the review finds that breaks function, the demo, the deployed app, secrets or the checks.
4. Work in parallel where tasks don't touch the same files. Batch related changes into one PR.
5. Well-known npm packages may be added without stopping. Log each one (name, exact version, why) in docs/decisions.md the same day.
6. No polish work until one cleanup pass on Dec 16: naming, refactors, docs wording and visual tidying wait for it unless they break something.
7. Fact-check only Forge and Rovo API facts against developer.atlassian.com, and the Devpost text. Nothing else needs a fact-check pass.
8. The Notion tracker is updated once a day, not per change.
9. The repo's own npm, forge and git commands are allow-listed (see .kiro/agents and .claude/settings.json). Everything else asks.
10. A missing Verified badge on a commit is a warning to report, not a stop.

Kept, never relaxed:

11. No secrets in any commit or file. The gitleaks pre-commit hook (.githooks/pre-commit) stays on and is never skipped (no --no-verify).
12. Every commit is authored as Pavan Aripakula with his GitHub noreply address, never an AI identity.
13. Never force-push, and never push directly to main.
14. Anything that spends money, such as Forge LLM billing, a paid Atlassian or Marketplace option, or a paid API, needs Pavan's yes first.

Merging:

15. Crew opens, reviews and merges its own PRs without waiting for Pavan. Merge with `gh pr merge <number> --squash --delete-branch` once `npm run check` passes, the gitleaks hook ran clean, and the one review pass found nothing that breaks function, the demo, secrets or the gate. Then pull main, start the next milestone and keep going. Stop and ask Pavan only for the kept rules: spending money, a secret, a force-push or history rewrite, a direct push to main, or forge deploy to production. After each merged PR, record what went wrong and what to do differently through Crew learning. Do not add a new repo file for it.
