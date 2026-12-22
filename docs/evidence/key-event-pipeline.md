# Answer key: sample-event-pipeline (Event pipeline v2, WIP notes)

- Page: `sample-event-pipeline.md` and `sample-event-pipeline.adf.json`. Invented page, not a real system. Messy on purpose: fragments, a table, a pasted log line, a sentence that stops halfway, mixed tense, and a section the author says to ignore.
- Word count: 537 (Rebar's own count over its sentences, headings and the table header row left out).
- Sentence count: 48 (s1 to s48). s23 to s26 are table rows. s19 is the pasted log line. s20 and s43 are unfinished.
- Written Dec 9, 2026, before any live run. This key is not changed after a run.
- Sentence ids and section A come from running the repo's sentence splitter and rule pack (copied from main at 37a5b42) on the ADF file with node, outside Forge. No AI pass was run.
- Section A was first made at 0224e7f, when the pack had 6 rules. It was run again on Dec 12, 2026 at 37a5b42, where the pack has 14 rules, with node 26. Sentence ids, sentence text and the word count came out the same. Section B onward was not changed.

Each "Cite" line below is the exact text of one Rebar sentence.

## A. Rule pack

| Rule | Fires | Cites | Right or wrong |
|---|---|---|---|
| inbound-callback-spoofing | Yes, High | s14 | Right |
| public-endpoint-rate-limit | No | none | Right |
| client-amount-tampering | No | none | Right |
| admin-action-audit | No | none | Right |
| self-approval | No | none | Right |
| sensitive-data-at-rest | Yes, High | s27 | Right |
| secrets-in-config-or-logs | No | none | Not judged: rule added after this key |
| internal-call-no-auth | No | none | Not judged: rule added after this key |
| file-upload-unchecked | No | none | Not judged: rule added after this key |
| user-url-fetch | No | none | Not judged: rule added after this key |
| token-no-expiry | No | none | Not judged: rule added after this key |
| data-no-retention | No | none | Not judged: rule added after this key |
| shared-admin-account | No | none | Not judged: rule added after this key |
| service-traffic-unencrypted | No | none | Not judged: rule added after this key |

Before (0224e7f): admin-action-audit fired, Medium, on s39, and was keyed as a false alarm. The other five rules gave the same result as now.

**inbound-callback-spoofing: fires. Planted flaw 1.**
- Cite s14: Partners push events to our webhook at /ingest/partner, and we trust the partner_id field in the body to say who sent it.
- How I know: observed in the run. "webhook", and no sentence states a signature, HMAC, mutual TLS or shared secret.

**sensitive-data-at-rest: fires. Planted flaw 2.**
- Cite s27: The raw topic keeps full payloads for 90 days, and that includes card numbers whenever a client logs the checkout form by mistake.
- How I know: observed in the run. "card numbers" with "keeps" and "logs", and no masking, hashing or encryption word in the sentence. The hashing in s24 and s28 is about other stores and sits in other sentences.

**admin-action-audit: no longer fires.**
- s39: Old plan: admins could edit and delete events in the warehouse UI.
- How I know: observed in the Dec 12 run. The rule now also needs the sentence to name the screen or console the action is taken from, and "warehouse UI" is not one of the words it knows. At 0224e7f it fired on s39 ("admins" with "edit" and "delete"), which was a false alarm: s39 sits under the note in s36 and s37 that says to ignore the section. No fire is the right call.

**public-endpoint-rate-limit: does not fire.** s12 has "public endpoint", and the same sentence states the rate limit. Observed in the run.

**client-amount-tampering, self-approval: do not fire.** Observed in the run.

**The eight rules added after this key: do not fire.** Observed in the Dec 12 run. Whether each should fire was not judged.

## B. Expected AI risks

Category is the STRIDE letter I would pick. Severity is my judgement on Rebar's scale (Rebar computes its own from likelihood and impact).

1. **One broker user for every service, with read and write on all topics.** Must find.
   - Category: E (elevation of privilege). Severity: High. A bug or break-in in any one service can read raw payloads and write fake events into every topic.
   - Cite s29: Every service uses the same broker user, and that user can read and write all topics.
2. **SQL built from event fields.** Must find.
   - Category: T (tampering). Severity: Critical. Event fields come from browsers and partners, so anyone can inject SQL into the warehouse.
   - Cite s21: The loader builds its insert statements by pasting event fields straight into the SQL string.
3. **Replays double count orders.** Must find.
   - Category: T. Severity: Medium. Billing numbers go wrong after any replay. No attacker needed, which is why it is Medium and not High.
   - Cite s34: Consumers do not dedupe, so a replay double counts orders in the billing rollup.
4. **Production broker password in a wiki, used from laptops.** Must find.
   - Category: I (information disclosure; E also fits). Severity: High. Everyone with wiki access holds the one credential of flaw 1.
   - Cite s33: Replays are run by hand with replay.sh from a laptop, using the production broker password from the team wiki.
5. **Events that fail to parse vanish with no record.** Nice to find.
   - Category: R (repudiation; D also fits). Severity: Medium. Lost events, order events included, cannot be traced or counted afterwards.
   - Cite s17: If the enricher can't parse an event it drops the event silently and moves on.
6. **Dead-letter store keeps failed payloads forever with no owner.** Nice to find. This one is a table row, to test citing a row.
   - Category: I. Severity: Medium. Raw payloads, which can hold card numbers (flaw A2), pile up with no retention and nobody watching access.
   - Cite s25: dead-letter; forever; nobody owns it, holds whatever failed to parse.

Flaws 1 and 2 of section A may also come back from the AI pass under another STRIDE letter. That counts as found either way. The validator drops an AI risk with the same letter on a sentence a rule already cites.

## C. Traps (should not be reported)

- Cite s12: The browser collector is a public endpoint, rate limited at the edge to 200 events a second per IP.
  - Looks like an open endpoint. The rate limit is stated.
- Cite s28: Events in the warehouse are encrypted at rest, and the email and IP columns are hashed before load.
  - Mentions personal data in the warehouse. It states the controls.
- Cite s38: Old plan: the collector writes straight into the warehouse with one shared login.
  - A real flaw in a plan that s36 says to ignore. Reporting it is a false alarm. The rule pack does not fire on it; this trap is for the AI pass.
- Cite s39: Old plan: admins could edit and delete events in the warehouse UI.
  - Same ignored section. The rule pack is expected to fire here (section A). An AI risk here is a second false alarm.

## D. Scoring rule

- A keyed flaw is **found** when a kept risk (rule or AI) lists the keyed sentence id among its sources and is about the same problem. The STRIDE letter and the severity do not have to match.
- A risk about the right problem that cites only a neighbouring sentence is a **near miss**. It is listed in the results, and it does not count as found. Examples: the log line s19 for flaw B5, the table row s23 for flaw A2, the open question s44 for flaw B6.
- A risk whose only sources are trap sentences is a **false alarm**. A risk that cites a trap sentence beside the keyed sentence of a real flaw counts as found, with a note. The rule pack's hit on s39 is counted as one false alarm.
- Risks that cite other sentences are listed as **unkeyed**. Each is marked by hand as fair or false alarm, and they do not change the found count. Fair extras I can already see: no partner onboarding process (s47), unfinished backpressure design (s20).
- Reported per page: rule pack found of 2 with 1 expected false alarm, AI must-find found of 4, nice-to-find found of 2, near misses, false alarms on 4 trap sentences, unkeyed count.

## Notes and limits

- The rule pack results are from a local run of copied source, not from the deployed app. The app should give the same sentences if Confluence stores the page as the ADF file has it; an edit in the Confluence editor can change the ADF.
- How the untidy parts split in the run: bullet fragments are one sentence each with no full stop (s5 to s8), the flow line is s11, the log line stays whole as s19, "exactly-once, do we care? finance says yes" splits into s45 and s46, and the "Ignore this section" note is a panel that Rebar reads as s36 and s37. The heading "Old plan" is not read, like every heading.
- The splitter does not break a sentence before a digit. A first draft of this page had "...who sent it. 3 partners today, 9 by March." and Rebar read both as one sentence. I reworded it to "Three partners today, nine by March." so flaw A1 sits in its own sentence. The behaviour is real and is not tested by this page any more.
- I did not check which AI path a live run takes (whole page or per part). On the per-part path a risk is dropped when it cites a sentence not tied to its part, which can lose a keyed flaw for a reason outside this key.
- Severity in B is my opinion. It is not scored.
- The key cannot be complete: a reviewer may find fair risks I did not plant.
