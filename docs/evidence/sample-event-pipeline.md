Invented design page, written as a Rebar sample. Not a real system.

# Event pipeline v2 (WIP notes, sorry for the mess)

writing this between meetings, will tidy before review. Numbers are from last Tuesday.

## Context

- v1 = cron + CSV dumps, falls over above ~4k events/sec
- marketing wants near real time funnels, finance wants order events for the billing rollup
- peak in the last sale: 11,400 events/sec, v1 lagged 6 hours
- budget: 3 broker nodes, no new headcount

We are replacing the cron jobs with a broker and three small services. Most of this is already running in staging, some of it was written before we agreed on anything.

## Design

collector -> broker (topic raw-events) -> enricher -> topic clean-events -> loader -> warehouse

The browser collector is a public endpoint, rate limited at the edge to 200 events a second per IP. It validated the JSON shape and stamps a server time on each event. Partners push events to our webhook at /ingest/partner, and we trust the partner_id field in the body to say who sent it. Three partners today, nine by March.

Enricher adds geo and device info, then writes to clean-events. If the enricher can't parse an event it drops the event silently and moves on. Example from last night:

2026-11-18T02:14:07Z WARN enricher partition=7 lag=48211 msg="parse failed, dropping" event_id=9f3a1c

Backpressure: when the broker is slow the collector

The loader builds its insert statements by pasting event fields straight into the SQL string. Loader runs every 30 seconds in batches of 5,000 and took about 4 seconds a batch in the staging test.

## Data

| Topic or table | Retention | Notes |
|---|---|---|
| raw-events | 90 days | full payloads |
| clean-events | 14 days | enriched, PII hashed |
| dead-letter | forever | nobody owns it, holds whatever failed to parse |
| warehouse events table | 3 years | finance needs 7, TBD |

The raw topic keeps full payloads for 90 days, and that includes card numbers whenever a client logs the checkout form by mistake. Events in the warehouse are encrypted at rest, and the email and IP columns are hashed before load.

## Access

- Every service uses the same broker user, and that user can read and write all topics.
- Warehouse: analysts get read on the events table through the BI tool, nothing else.
- on-call = data platform, 2 people, pager goes off when lag is over 100k

## Replay

When the loader breaks we replay from raw-events. Replays are run by hand with replay.sh from a laptop, using the production broker password from the team wiki. Consumers do not dedupe, so a replay double counts orders in the billing rollup. Happened once in staging already, finance did not notice because staging.

## Old plan

> Ignore this section. It is the old plan from the September draft, kept so the links in old tickets do not break.

Old plan: the collector writes straight into the warehouse with one shared login. Old plan: admins could edit and delete events in the warehouse UI.

## Rollout

- staging now, prod shadow mode the week of Dec 14 (v1 keeps running next to it)
- marketing dashboards move first, then product analytics
- cut over finance last, after one full month end in shadow
- Schema registry: we were going to

## Open questions

- who owns dead-letter??
- exactly-once, do we care? finance says yes
- partner onboarding doc doesn't exist
- what happens to the 6 v1 cron jobs, delete or keep for a quarter
