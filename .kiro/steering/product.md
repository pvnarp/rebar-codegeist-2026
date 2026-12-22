---
inclusion: always
---

# Rebar product decisions

Settled by Pavan. Do not raise them again. Detail and reasons are in [docs/decisions.md](../../docs/decisions.md).

Dec 9, 2026:

1. No AI retries on a slow, out-of-quota or failed model call. Show "AI pass skipped" with the rule pack's threats. Why: retries add paid calls.
2. No new Jira scope for who accepted a threat. The story description says "Accepted by @person on YYYY-MM-DD" through a Jira mention. Why: a display name needs `read:jira-user`.
3. No page-delete cleanup and no `write:confluence-content` scope. Why: a broad write scope for one event is not worth a new consent on every site.
