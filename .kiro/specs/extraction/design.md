# Design: extraction pass

Built. The tasks are in [tasks.md](tasks.md).

## Pipeline

From architecture.md, steps 2 and 3, then step 4 per part:

1. Sentences exist already ([core-draft](../core-draft/design.md)).
2. Extract with Haiku: components (element type, trust zone), flows (crosses boundary), assets, assumptions, each citing sentence ids.
3. Validate: drop uncited items and flows to unknown components, merge duplicates, and stop at more than 15 components to ask for a section.
4. Draft per component with only the allowed STRIDE letters (table in architecture.md), feeding the existing drafting pass.

The Haiku model id and whether the `llm` module needs a change are open: fact-check against developer.atlassian.com before building (working rule 7).

## Modules

| Path | Job |
|---|---|
| `prompts/extract-v1.ts` | Prompt, schema as forced tool parameters, `PROMPT_VERSION` |
| `src/extract/` | The extraction call and its retry |
| `src/validate/` | A system model validator beside `ai-threats.ts` |
| `src/store/schema.ts` and a new store file | `component` and `flow` tables by a new migration |
| `src/draft/ai-job.ts` or a sibling job | Run extraction before drafting, sharing the cache key and daily cap |
| `src/index.ts`, `manifest.yml` | Wiring; a new consumer only if the job is separate |

## Data model

| Table | Key fields |
|---|---|
| `model_component` | page_id, text_hash, job_version, position, component_id, name, kind, boundary_id, source_sids |
| `model_flow` | page_id, text_hash, job_version, position, flow_id, from_id, to_id, data, crosses_boundary, source_sids |

Threats are tied to their component by its exact name in the threat's part, not by a component id column: ids are renumbered on each extraction ([docs/decisions.md, "Drafting and AI"](../../../docs/decisions.md#drafting-and-ai)).

## Testing

- Unit tests for every validation rule, with a mocked LLM.
- Golden test: the refunds sample keeps its six threats, now tied to named parts.
