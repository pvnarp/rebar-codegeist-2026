# Rebar specs

One folder per area. Each holds requirements.md, design.md and tasks.md, and each tasks.md is the source of truth for what is built in that area. On any conflict, [docs/product.md](../../docs/product.md) wins.

In the order they were built:

| Area | What it covers |
|---|---|
| [core-draft](core-draft/) | The rule pack's threats, each tied to its sentence, and the review decisions |
| [ai-pass](ai-pass/) | The background AI pass that drafts more threats |
| [jira-stories](jira-stories/) | One Jira story per accepted threat, and its status back on the page |
| [rovo-agent](rovo-agent/) | The Threat reviewer agent and its actions |
| [extraction](extraction/) | The system's parts, flows and trust boundaries, read from the page |
| [threat-map](threat-map/) | The map of parts and flows with their threats |
| [review-view](review-view/) | The full-screen review, and Rebar's own design as a sample page |
| [live-pins](live-pins/) | Updates on an open page, and the byline's color |
| [first-run](first-run/) | Welcome, sample pages, settings, empty states and errors |
| [second-look](second-look/) | What changed after a page edit, and threats for those parts only |
