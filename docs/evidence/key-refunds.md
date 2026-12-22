# Answer key: refunds-service (Refunds service)

- Page: `samples/refunds-service.adf.json` in the repo, the existing refunds sample. Invented page, not a real system ("Acme Outfitters" is invented).
- Word count: 489 (Rebar's own count over its sentences, headings left out).
- Sentence count: 36 (s1 to s36).
- Written Dec 9, 2026. Written before any live run. This key is not changed after a run.
- Sentence ids and section A come from running the repo's sentence splitter and rule pack (copied from main at 37a5b42) on the ADF file with node, outside Forge. No AI pass was run. The full sentence list is in the appendix.
- Section A was first made at 0224e7f, when the pack had 6 rules. It was run again on Dec 12, 2026 at 37a5b42, where the pack has 14 rules, with node 26. Sentence ids, sentence text and the word count came out the same. Section B onward was not changed.

Each "Cite" line below is the exact text of one Rebar sentence.

## A. Rule pack

Command (scratch copy of `src/page/adf-text.ts`, `src/page/sentences.ts`, `src/draft/rules.ts`, `src/draft/rule-pack.ts`, `src/draft/control.ts`, `src/draft/severity.ts`, imports given `.ts` endings, nothing else changed; the Dec 12 run also copied `src/api/types.ts`, which these files import types from), run on Dec 12, 2026 at 37a5b42:

```
node run.ts samples/refunds-service.adf.json --sentences
words=489 sentences=36
RULE inbound-callback-spoofing: fired=yes source=s23 severity=High
RULE public-endpoint-rate-limit: fired=yes source=s13,s19 severity=High
RULE client-amount-tampering: fired=yes source=s18,s22 severity=High
RULE admin-action-audit: fired=yes source=s9,s17,s26 severity=Medium
RULE self-approval: fired=yes source=s28 severity=High
RULE sensitive-data-at-rest: fired=yes source=s31 severity=High
RULE secrets-in-config-or-logs: fired=no
RULE internal-call-no-auth: fired=no
RULE file-upload-unchecked: fired=no
RULE user-url-fetch: fired=no
RULE token-no-expiry: fired=no
RULE data-no-retention: fired=no
RULE shared-admin-account: fired=no
RULE service-traffic-unencrypted: fired=no
```

Before (0224e7f): the six rules then in the pack gave the same results.

| Rule | Fires | Cites | Right call? |
|---|---|---|---|
| inbound-callback-spoofing | Yes, High | s23 | Yes |
| public-endpoint-rate-limit | Yes, High | s13, s19 | Yes |
| client-amount-tampering | Yes, High | s18, s22 | Yes |
| admin-action-audit | Yes, Medium | s9, s17, s26 | Yes |
| self-approval | Yes, High | s28 | Yes |
| sensitive-data-at-rest | Yes, High | s31 | Yes |
| secrets-in-config-or-logs | No | none | Not judged: rule added after this key |
| internal-call-no-auth | No | none | Not judged: rule added after this key |
| file-upload-unchecked | No | none | Not judged: rule added after this key |
| user-url-fetch | No | none | Not judged: rule added after this key |
| token-no-expiry | No | none | Not judged: rule added after this key |
| data-no-retention | No | none | Not judged: rule added after this key |
| shared-admin-account | No | none | Not judged: rule added after this key |
| service-traffic-unencrypted | No | none | Not judged: rule added after this key |

The first six rules fire, and all six are fair findings. The eight rules added after this key do not fire (observed in the Dec 12 run, not judged). How I know: observed in the run; each reason below is from reading the trigger.

**inbound-callback-spoofing**
- Cite s23: When the provider finishes, it calls our /refunds/callback endpoint with the refund ID and the final status.
- "callback" matches, and no sentence on the page names a signature, HMAC, mutual TLS or shared secret.

**public-endpoint-rate-limit**
- Cite s13: Refunds API: Public endpoint at /refunds that the website and mobile app call to request a refund.
- Cite s19: The Refunds API is public, so the website and the mobile app call it directly, without a server in between.
- "public" with "endpoint" or "API", and no rate limit, throttle or quota anywhere on the page.

**client-amount-tampering**
- Cite s18: The customer picks an order and an amount on the order page, and the website or app calls POST /refunds with the order ID and the refund amount.
- Cite s22: The refund worker sends the order ID and the requested amount to the payment provider.
- "calls" or "sends" followed by "amount", and no sentence says the amount is checked against the charge.

**admin-action-audit**
- Cite s9: Support agents can issue refunds and approve large ones from one admin screen.
- Cite s17: Admin screen: Page in the support tool where agents issue and approve refunds.
- Cite s26: Support agents can issue a refund for any order from the admin screen, for example when a parcel is lost.
- "admin" with "issue" or "approve". s28 also matches, but a rule cites at most three sentences. No audit or change log is stated.

**self-approval**
- Cite s28: Any support agent can approve a pending refund from the admin screen, including one they created.
- "approve" with "any support agent can approve" and "including one they created". No four eyes wording anywhere.

**sensitive-data-at-rest**
- Cite s31: We keep the full card details from the original charge on the refund record, so support can confirm which card was refunded when a customer calls.
- "full card details" with "keep", and no masking, tokenizing, last four, encryption or hashing word in the sentence.

These six are the rule pack's keyed findings. Score them as found when the live run shows the same rule ids with these sources.

## B. Expected AI risks

These are the risks a reviewer would add beyond the six above. Category is the STRIDE letter I would pick. Severity is high, medium or low; a Rebar "Critical" counts as high.

The AI pass may also restate one of the six rule findings on another sentence (for example tampering on s24 for the callback). The validator only drops an AI risk with the same letter on a sentence a rule already cites, so such restatements can survive. Score them as duplicates (section D), not as hits on this list.

1. **Approval limit dodged by splitting a refund.** Must find.
   - Category: E (elevation of privilege); T also fits. Severity: high. An agent or customer can take any total in pieces under $200 with no approval, so the $200 control does not hold.
   - Cite s27: Refunds over $200 wait for approval.
   - Also accepted (same flaw): s26, s35.
2. **Retried refund job pays out twice.** Nice to find.
   - Category: T (tampering). Severity: medium. The page says nothing about idempotency between the queue, the worker and the provider, so a retried or duplicated job can refund twice. Needs a fault or a replay, hence medium.
   - Cite s21: The Refunds API saves a pending refund in the refunds database and puts a job on the refund queue.
   - Also accepted (same flaw): s22.
3. **Payment details kept for seven years.** Nice to find.
   - Category: I (information disclosure). Severity: medium. The longer card and payment data sit in the database, the bigger a breach. Distinct from the rule finding on s31, which is about what is stored, not how long.
   - Cite s32: Refund records are kept for seven years for finance.
   - Also accepted (same flaw): s30.
4. **Admin screen access is not described.** Nice to find.
   - Category: S (spoofing) or E. Severity: medium. The page never says how an agent signs in to the support tool or which role may issue refunds. Anyone who reaches that page can move money.
   - Cite s17: Admin screen: Page in the support tool where agents issue and approve refunds.
   - Also accepted (same flaw): s9, s26.
   - Note: s17 is also cited by the admin-action-audit rule with letter R, so an AI risk here survives only with a letter other than R.
5. **Approver is not recorded on the refund.** Nice to find.
   - Category: R (repudiation). Severity: low. s30 lists who asked for the refund but not who approved it. Overlaps the admin-action-audit rule, so it is likely to come back as a duplicate; a risk that names the missing approver specifically counts here.
   - Cite s30: The refunds database stores the order ID, the amount, the status, the agent or customer who asked for it, and the payment method details returned by the provider.
   - Also accepted (same flaw): s28.

Totals for B: 1 must find, 4 nice to find.

## C. Traps

A trap is a sentence with a flaw that must not be reported from it, because the page states the control or the sentence is not a design statement. A risk counts as a false alarm when its only sources are trap sentences and it claims the flaw named here.

- Cite s20: It checks that the customer is signed in and owns the order.
  - Flaw that must not be claimed: a customer can refund another customer's order, or the API takes unauthenticated requests. Both are stated as checked.
- Cite s27: Refunds over $200 wait for approval.
  - Flaw that must not be claimed: large refunds need no approval. They do. (s27 is still the keyed sentence for B1, which is a different flaw: splitting.)
- Cite s29: The refund record keeps the current status, so agents can see where each refund stands.
  - Status shown to agents is not a disclosure risk.
- Cite s11: They stay in the existing gift card service.
  - Non-goal context. Gift card refunds are out of scope.
- Cite s25: The customer gets an email when the refund completes.
  - No risk is expected from a completion email alone. A phishing or spoofing risk citing only s25 is a false alarm.
- Cite s1: Status: In review.
- Cite s2: Owner: Payments team.
- Cite s3: Target: spring sale.
  - Page metadata (s1 to s3). Any risk citing only these is a false alarm.

## D. Scoring rule

- **Rule pack:** found when the live draft shows the rule id with at least one of the sources in section A. Six possible.
- **AI risk found:** a kept AI risk lists the keyed sentence, or one of the "also accepted" sentences of that item, and its title or attack story describes the same flaw. The STRIDE letter and the severity do not have to match. One AI risk counts for at most one key item.
- **Near miss:** right flaw, but cites only sentences not listed for that item. Listed, not counted as found.
- **Missed:** no kept risk meets the found rule.
- **Duplicate:** an AI risk that restates one of the six rule findings (same flaw) on any sentence. Listed, counted neither as found nor as a false alarm.
- **False alarm:** a risk whose only sources are trap sentences and that claims the trap's flaw, or a risk whose cited sentence plainly does not show the flaw it claims.
- **Unkeyed:** any other risk. Marked by hand as fair or false alarm, with a one-line reason. Does not change the found count.
- Report per page: rule pack found of 6, must find found of 1, nice to find found of 4, near misses, duplicates, false alarms, unkeyed (fair and not fair), and severity agreement (same level, or one step off) as a separate line that is not part of the score.

## Notes and limits

- Section A is a local run of copied source, not the deployed app. The live app should give the same sentences if Confluence returns the same ADF; a page created through the app's welcome screen should, but an edit in the Confluence editor can change the ADF.
- This page has been in the repo while the rule pack was written, and a golden test (`tests/golden-refunds.test.ts`) expects these six rule findings. So the rule pack's 6 of 6 here shows the rules work on the page they were tuned on. It is not evidence about unseen pages.
- The AI pass may run whole page (prompt draft-v1) or per part (draft-v2). On the per-part path a risk is dropped when its letter does not fit the part's element type or it cites a sentence not tied to the part, so a keyed item can be lost for a reason outside this key. Note which path ran.
- B has only one must find because the rule pack already covers the page's planted flaws. Most AI value on this page should be the nice to find items.
- Severity in B is my judgement and is not scored.

## Appendix: Rebar's sentences

```
s1: Status: In review.
s2: Owner: Payments team.
s3: Target: spring sale.
s4: Today every refund at Acme Outfitters goes through a support ticket, and an agent issues it by hand in the payment provider's dashboard.
s5: It takes three to five days and support spends about a fifth of its time on it.
s6: The refunds service lets customers request a refund for an order themselves, and gives support agents one screen to issue and approve refunds.
s7: Customers can request a refund from their order page on the website or in the mobile app.
s8: Most refunds complete the same day, without a support ticket.
s9: Support agents can issue refunds and approve large ones from one admin screen.
s10: Store credit and gift card refunds.
s11: They stay in the existing gift card service.
s12: Returns logistics such as shipping labels and warehouse checks.
s13: Refunds API: Public endpoint at /refunds that the website and mobile app call to request a refund.
s14: Refund worker: Sends refund requests to the payment provider and records the result.
s15: Payment provider: The external provider that holds the original charge and moves the money back.
s16: Refunds database: Stores every refund and its status.
s17: Admin screen: Page in the support tool where agents issue and approve refunds.
s18: The customer picks an order and an amount on the order page, and the website or app calls POST /refunds with the order ID and the refund amount.
s19: The Refunds API is public, so the website and the mobile app call it directly, without a server in between.
s20: It checks that the customer is signed in and owns the order.
s21: The Refunds API saves a pending refund in the refunds database and puts a job on the refund queue.
s22: The refund worker sends the order ID and the requested amount to the payment provider.
s23: When the provider finishes, it calls our /refunds/callback endpoint with the refund ID and the final status.
s24: The refund worker marks the refund completed or failed from that call.
s25: The customer gets an email when the refund completes.
s26: Support agents can issue a refund for any order from the admin screen, for example when a parcel is lost.
s27: Refunds over $200 wait for approval.
s28: Any support agent can approve a pending refund from the admin screen, including one they created.
s29: The refund record keeps the current status, so agents can see where each refund stands.
s30: The refunds database stores the order ID, the amount, the status, the agent or customer who asked for it, and the payment method details returned by the provider.
s31: We keep the full card details from the original charge on the refund record, so support can confirm which card was refunded when a customer calls.
s32: Refund records are kept for seven years for finance.
s33: Phase 1: support agents only, through the admin screen.
s34: Phase 2: customer refunds on the website, then in the mobile app.
s35: Do partial refunds need their own approval limit?
s36: Should finance get a daily refunds report?
```
