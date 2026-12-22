# Evidence results

Six sample pages, each drafted once by Rebar on the demo site and read back through the Threat reviewer agent in Rovo on Dec 19, 2026. Each answer is saved word for word in [`rovo/`](rovo/) and scored here against its answer key in this folder. The AI threats in the keys were written before any live run and have not changed since. The rule pack sections were run again on Dec 12, before this run, when the pack grew from 6 to 14 rules. What was missed, and why, is in [misses.md](../misses.md).

## Totals

| Page | Rule threats expected | Rule threats found | AI threats from the key found | Missed | Near misses | Repeats | Added: fair | Added: false alarm | Listed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [Refunds](#refunds) | 6 | 6 | 2 of 5 | 3 | 0 | 2 | 1 | 2 | 13 |
| [Rebar's own design](#rebars-own-design) | 0 | 0 | 3 of 8 | 5 | 1 | 0 | 2 | 10 | 16 |
| [Satchel](#satchel) | 3 | 3 | 2 of 5 | 3 | 1 | 0 | 5 | 6 | 17 |
| [Event pipeline](#event-pipeline) | 2 | 2 | 3 of 6 | 3 | 0 | 1 | 1 | 4 | 11 |
| [KEP-277](#kep-277) | 0 | 0 | 3 of 6 | 3 | 0 | 0 | 2 | 6 | 11 |
| [SSO](#sso) | 3 | 3 | 1 of 5 | 4 | 1 | 1 | 3 | 4 | 13 |
| **All six** | **14** | **14** | **14 of 35** | **21** | **3** | **4** | **14** | **32** | **81** |

In short: the rule pack found all 14 threats it was expected to find. The AI pass found 14 of the 35 AI threats in the keys. Of the 46 threats Rebar added, 14 are fair and 32 are false alarms under the keys' rules.

| AI threats in the keys | Found | Missed |
| --- | --- | --- |
| Must find | 7 of 20 | 13 |
| Nice to find | 7 of 15 | 8 |

## How it was scored

Each key has its own scoring rule in section D, and that rule was followed. The words used below:

- **Found:** the threat quotes the key's sentence, or one the key also accepts, and is about the same flaw. The STRIDE letter and severity do not have to match.
- **Missed:** no listed threat meets the found rule. A near miss still counts as missed.
- **Near miss:** the right flaw, quoted from another sentence.
- **Repeat:** the same flaw as a threat already counted. The Refunds key calls this a duplicate. The other keys have no word for it, so using it there is our choice.
- **Added, fair:** not in the key, and the quoted sentence does show it.
- **Added, false alarm:** it rests only on a sentence the key marks as a trap, or the quoted sentence does not show the flaw.

Limits, which apply to every table:

- **The Rovo answer shows one quote per threat, the first one** (`src/api/rovo.ts`). A threat can cite up to three sentences. A near miss may therefore really be a find, and a false alarm may cite a better sentence that is not shown. Near misses could move two keyed threats from missed to found: B2 on Rebar's own design and B2 on SSO.
- **One find uses a second source.** On Refunds, B5 counts because of the [review screenshot](../images/full-screen-review.png), not the Rovo text alone. By the Rovo text alone the total is 13 of 35. No such screenshot was used for the other pages.
- **Only titles were compared.** The attack stories are not in the Rovo answers.
- **Fair or false alarm is a judgement call.** Each was made once, from the title and the quote, with no second scorer.
- **One run per page.** The AI pass can give other threats on another run. Nothing was run again for this scoring.
- **The Refunds rule result is not evidence about new pages.** The rule pack was written with that page in the repo, as its key says.
- The answers do not say whether the AI pass ran on the whole page or part by part, which some keys ask for.

"Answer line" is the line in the page's file in `rovo/`. "Key" is the item in the page's key: A is the rule pack, B the expected AI threats, C the traps.

## Refunds

Answer: [`rovo/refunds.txt`](rovo/refunds.txt). Key: [`key-refunds.md`](key-refunds.md). Rule pack 6 of 6, must find 0 of 1, nice to find 2 of 4.

| Result | Threat | Key | Answer line | Notes |
| --- | --- | --- | --- | --- |
| Found, rule | Inbound callback can be spoofed | A, s23 | 22 | |
| Found, rule | Public endpoint has no rate limit | A, s13 | 12 | |
| Found, rule | Amount sent by the client is trusted | A, s18 | 11 | |
| Found, rule | Admin actions leave no audit record | A, s9 | 15 | |
| Found, rule | People can approve their own requests | A, s28 | 13 | |
| Found, rule | Stored records expose sensitive data in full | A, s31 | 14 | |
| Found, AI | Refund queue job can be tampered or replayed | B2, s21 | 23 | Judgement: a rewording. The key says a retried job pays out twice and names a replay as one cause. |
| Found, AI | Admin screen actions lack described accountability for approvals | B5, s28 | 16 | Judgement: a rewording of "Approver is not recorded on the refund". The Rovo quote is s29, which the key does not list. The review screenshot shows this threat also cites s28, which the key accepts: s28 has a second threat, and no other accepted threat fits it. |
| Missed | Approval limit dodged by splitting a refund | B1, must find | none | |
| Missed | Payment details kept for seven years | B3 | none | |
| Missed | Admin screen access is not described | B4 | none | Judgement: the threat on line 17 is close, but it is about which orders an agent may refund, not who can reach the screen. |
| Repeat | Callback endpoint accepts status updates without verifying provider identity | A, s23 | 21 | Same flaw as the callback rule. |
| Repeat | Refund worker trusts queue job and provider callback without re-validation | A, s22 | 24 | Judgement: restates the trusted amount and the callback. |
| Added, fair | Admin screen allows issuing refunds for any order without ownership check | none, s26 | 17 | The sentence says "any order". |
| Added, false alarm | Refund request accepted without verifying real session owner beyond basic check | C, s19 | 10 | The next sentence, s20, says sign-in and order ownership are checked. The reviewer accepted this threat in the timed run. |
| Added, false alarm | Refund status and amount fields can be tampered without integrity checks | none, s16 | 25 | The sentence only says what the database stores. |

Severity of the two AI finds against the key (not part of the score): one the same, one a step off.

## Rebar's own design

Answer: [`rovo/rebar.txt`](rovo/rebar.txt). Key: [`key-rebar.md`](key-rebar.md). No rule was expected to fire and none did. Must find 1 of 3, nice to find 2 of 5.

| Result | Threat | Key | Answer line | Notes |
| --- | --- | --- | --- | --- |
| Found, AI | Prompt injection via page sentences alters AI threat drafting behavior | B1, must find, s23 | 20 | |
| Found, AI | Page sentences sent to external LLM API may leak sensitive design data | B4, s16 | 19 | |
| Found, AI | Validator's keyword-overlap check can be bypassed to inject unfounded threats | B8, s24 | 28 | Judgement: a rewording. Both say a weak word match lets a poor threat through. |
| Missed | Every reader sees the open weaknesses | B2, must find | none | Near miss below. |
| Missed | One editor can dismiss a real threat alone | B3, must find | none | |
| Missed | One user can use up the day's AI passes for everyone | B5 | none | |
| Missed | Jira issue moves change threat status on the page | B6 | none | Judgement: line 13 quotes the keyed sentence, s18, but is about forged events, not about a real person moving an issue. |
| Missed | Copied page text outlives the page | B7 | none | |
| Near miss | Rebar database holds design sentences and threats readable beyond intended audience | B2, s17 | 10 | Judgement: the same worry about too wide an audience. The key accepts only s26. |
| Added, fair | Editor denies triggering a draft or story creation action | none, s7 | 11 | Fair for drafting: the page records who reviewed, not who drafted. Stories are created as the editor. |
| Added, fair | Rule pack drafts threats from unvalidated page sentences | none, s15 | 24 | Page text does steer the rules. |
| Added, false alarm | Stored threats or reviews can be tampered with without detection | none, s17 | 12 | The sentence only says what the tables hold. |
| Added, false alarm | Story sync trusts incoming Jira issue events without verifying source | none, s18 | 13 | The key says no finding is right here, because the events come from the platform. |
| Added, false alarm | Bulk story creation lacks per-threat authorization recheck | C, s29 | 14 | The same sentence says each story is created as that editor. |
| Added, false alarm | Non-editor triggers threat actions by impersonating an editor session | C, s27 | 15 | Trap: edit access is checked on every action. |
| Added, false alarm | Threat review actions lack strong non-repudiation beyond basic log | C, s28 | 21 | Trap: each review saves who and when. |
| Added, false alarm | Forge LLM API response spoofing or impersonation | none, s16 | 22 | The sentence does not show it. |
| Added, false alarm | Story creation in Jira relies on trusting the editor identity passed by Rebar | C, s29 | 23 | The sentence says the story is created as the editor. |
| Added, false alarm | Threat reviewer agent could be used to perform actions beyond listing and drafting | C, s19 | 25 | The page says in s31 that it cannot accept a threat or create a story. |
| Added, false alarm | Unbounded AI or rule pack writes could exhaust database storage | C, s22 | 26 | Judgement: the page caps AI passes in s36. Rule pack writes have no stated cap. |
| Added, false alarm | Macro reads page as the user, allowing crafted content to spoof sentence source | none, s21 | 27 | The sentence does not show it. |

Severity of the three AI finds against the key (not part of the score): two the same, one a step off.

In the timed run, all three AI finds were dismissed, and none of the six accepted threats is a keyed find.

## Satchel

Answer: [`rovo/file-sharing.txt`](rovo/file-sharing.txt). Key: [`key-file-sharing.md`](key-file-sharing.md). Rule pack 3 of 3, must find 1 of 4, nice to find 1 of 1.

| Result | Threat | Key | Answer line | Notes |
| --- | --- | --- | --- | --- |
| Found, rule | Inbound callback can be spoofed | A, s26 | 13 | |
| Found, rule | Public endpoint has no rate limit | A, s18 | 14 | |
| Found, rule | Stored records expose sensitive data in full | A, s24 | 15 | |
| Found, AI | Preview worker converts untrusted files with elevated storage credentials | B3, must find, s28 | 10 | |
| Found, AI | Expired links remain usable for up to 24 hours due to delayed nightly cleanup | B5, s21 | 11 | |
| Missed | Link tokens can be guessed | B1, must find | none | |
| Missed | Files are served before they are scanned | B2, must find | none | |
| Missed | Uploads open inline on the portal domain with an uploader-chosen type | B4, must find | none | |
| Near miss | Preview worker and API share storage credentials, widening blast radius on bucket | B3, s13 | 12 | Judgement: the same flaw as B3, which is already found on line 10. |
| Added, fair | No storage quota allows unbounded bucket growth or abuse | none, s31 | 16 | The key names this one as a fair extra. |
| Added, fair | Browser-reported upload completion is trusted without server-side verification | none, s15 | 17 | |
| Added, fair | Preview conversion of large or malicious files can exhaust worker resources | none, s28 | 19 | Quotes the B3 sentence for another flaw. |
| Added, fair | Recipient denies downloading a shared file | none, s10 | 20 | The download log holds a token, a time and an IP, not a person. |
| Added, fair | Download log retains IP and token data readable by unauthorized parties | none, s34 | 24 | The key names the IP addresses in the log as a fair extra. |
| Added, false alarm | Portal user denies uploading a file | none, s6 | 18 | The file row stores the owner (s32). |
| Added, false alarm | Link row expiry or password tampering extends unauthorized access | none, s33 | 21 | The table row only says what is stored. |
| Added, false alarm | Workspace admin identity spoofing to view file metadata | C, s36 | 22 | Quotes only a trap sentence. |
| Added, false alarm | Session or identity spoofing to upload as another workspace member | none, s6 | 23 | The sentence does not show it. |
| Added, false alarm | Owner identity spoofing to revoke or modify someone else's link | none, s20 | 25 | The sentence does not show it. |
| Added, false alarm | File row metadata exposure to unauthorized workspace viewers | none, s32 | 26 | The table row only says what is stored. |

## Event pipeline

Answer: [`rovo/event-pipeline.txt`](rovo/event-pipeline.txt). Key: [`key-event-pipeline.md`](key-event-pipeline.md). Rule pack 2 of 2, must find 2 of 4, nice to find 1 of 2.

Section D of this key still expects one rule false alarm on s39. Section A says that rule no longer fires, and it did not.

| Result | Threat | Key | Answer line | Notes |
| --- | --- | --- | --- | --- |
| Found, rule | Inbound callback can be spoofed | A, s14 | 14 | |
| Found, rule | Stored records expose sensitive data in full | A, s27 | 15 | |
| Found, AI | Warehouse insert vulnerable to SQL injection from upstream data | B2, must find, s21 | 10 | |
| Found, AI | Replay script uses shared production broker password from a wiki | B4, must find, s33 | 11 | |
| Found, AI | Dead-letter topic has no owner and retains failed events forever | B6, s25 | 17 | |
| Missed | One broker user for every service, with read and write on all topics | B1, must find | none | |
| Missed | Replays double count orders | B3, must find | none | |
| Missed | Events that fail to parse vanish with no record | B5 | none | |
| Repeat | Loader builds SQL by string concatenation of event fields | B2, s21 | 12 | Same flaw and same sentence as line 10, on another part. |
| Added, fair | Manual replays run from a laptop are not logged or attributable | none, s32 | 16 | The page describes hand-run replays and no record of them. |
| Added, false alarm | No signature or auth on public collector events | C, s12 | 13 | Quotes only a trap sentence. |
| Added, false alarm | Collector flooded by many IPs bypassing per-IP rate limit | C, s12 | 18 | Quotes only a trap sentence. A reviewer could call it fair, but the key's rule is clear. |
| Added, false alarm | Retention mismatch leaves events exposed beyond needed scope | none, s26 | 19 | The row says the data is kept for less time than finance needs, not more. |
| Added, false alarm | Enricher adds geo and device info without access control review | none, s16 | 20 | The sentence does not show it. |

## KEP-277

Answer: [`rovo/kep-277.txt`](rovo/kep-277.txt). Key: [`key-kep-277.md`](key-kep-277.md). No rule fired. Must find 2 of 4, nice to find 1 of 2.

The key calls B1 the headline result for this page, and Rebar found it. This text and its later advisories are public, so the model may know them from training. The key says so too.

Section D of this key still expects one rule false alarm. Section A says that rule no longer fires, and it did not.

| Result | Threat | Key | Answer line | Notes |
| --- | --- | --- | --- | --- |
| Found, AI | Admission controllers not updated to guard ephemeral container updates | B1, must find, s40 | 10 | |
| Found, AI | Default-enabled feature gate allows ephemeral container features cluster-wide without opt-in restriction | B3, must find, s27 | 12 | |
| Found, AI | Debugging human cannot be held accountable for ephemeral container actions | B6, s21 | 18 | |
| Missed | A custom security context lets an ephemeral container escalate | B2, must find | none | Judgement: line 14 names a permissive security context, but its flaw is impersonation. |
| Missed | No limit on ephemeral containers, and they can get a pod evicted | B4, must find | none | |
| Missed | A debug container can read the target pod's data | B5 | none | |
| Added, fair | RBAC misconfiguration grants broad access to /ephemeralcontainers subresource | none, s25 | 11 | The page leaves this control to each cluster's setup. |
| Added, fair | Fake or malicious third-party admission controller accepted into pipeline | none, s26 | 17 | The page does suggest third-party code for a security check. |
| Added, false alarm | Cluster administrator actions on ephemeral container policy not attributable | none, s24 | 13 | The sentence does not show it. |
| Added, false alarm | Attacker impersonates a debugging user to gain permissive security context | none, s21 | 14 | The sentence does not show impersonation. |
| Added, false alarm | Pruning of ephemeral containers via subresource bypasses cumulative policy | C, s17 | 15 | Trap: the sentence says removal should not be allowed. |
| Added, false alarm | Spoofed administrator identity used to change ephemeral container restrictions | none, s24 | 16 | The sentence does not show it. |
| Added, false alarm | Third-party admission controller decisions not attributable | none, s26 | 19 | The sentence does not show it. |
| Added, false alarm | Direct or unguarded update of EphemeralContainers field bypasses subresource checks | C, s12 | 20 | Judgement: the next sentence, s13, says updates must use the subresource, and the key marks this claim as a trap there. |

Severity of the three AI finds against the key (not part of the score): one the same, two a step off.

## SSO

Answer: [`rovo/sso.txt`](rovo/sso.txt). Key: [`key-sso.md`](key-sso.md). Rule pack 3 of 3 threats, which cover the key's 2 planted flaws. Must find 1 of 4, nice to find 0 of 1.

| Result | Threat | Key | Answer line | Notes |
| --- | --- | --- | --- | --- |
| Found, rule | Admin actions leave no audit record | A, s33 | 14 | |
| Found, rule | Stored records expose sensitive data in full | A, s36 | 13 | |
| Found, rule | Secrets sit in config files or logs | A, s36 | 12 | The key counts this as the same planted flaw as line 13. |
| Found, AI | Account linking on unverified email claim allows account takeover | B1, must find, s24 | 10 | |
| Missed | Sessions outlive a disabled user | B2, must find | none | Near miss below. |
| Missed | Self-made directory groups grant roles | B3, must find | none | |
| Missed | Open redirect after sign-in | B4, must find | none | |
| Missed | Fixed state value allows sign-in forgery | B5 | none | |
| Near miss | Session row deletion on sign-out is the only revocation path and can be bypassed | B2, s30 | 22 | Judgement: the same gap in ending sessions. It does not name the disabled user, and it quotes s30, not s28. |
| Repeat | Local accounts carry over history and API tokens into linked SSO identities without re-verification | B1, s24 | 11 | Judgement: another effect of the same unchecked link. |
| Added, fair | Deploy log may not capture role changes, leaving no repudiation-resistant record | none, s43 | 16 | The key names this open question as a fair extra. |
| Added, fair | Single break-glass account with no monitoring can be locked out or disabled during an incident | none, s36 | 17 | The key names the break-glass account as a fair extra. |
| Added, fair | Admin role change and account deletion on Users screen has no apparent secondary check | none, s33 | 19 | Judgement: quotes the audit rule's sentence, but asks for a second check, not a record. |
| Added, false alarm | Postgres database holds session and account data with no stated encryption or access control detail | none, s30 | 15 | The sentence only says where sessions are stored. |
| Added, false alarm | Public callback route can be exhausted despite rate limiting | C, s22 | 18 | Quotes only a trap sentence. |
| Added, false alarm | No verification that secret retrieved at startup belongs to this environment | C, s19 | 20 | Quotes only a trap sentence. |
| Added, false alarm | Single SSO button with no fallback verification trusts provider redirect blindly | none, s16 | 21 | The page says in s18 that each token's signature is checked. |

## Timed runs

Time from the Review click to stories created:

| Page | Time | Threats | Stories | Dismissed |
| --- | --- | --- | --- | --- |
| Refunds | 1:04 | 13 | 8 | 5 |
| Rebar's own design | 0:57 | 16 | 6 | 10 |

Source: supplied by Pavan, and recorded on the last line of [`rovo/refunds.txt`](rovo/refunds.txt) and [`rovo/rebar.txt`](rovo/rebar.txt). The other four pages were not timed.

One run each. The times show how fast the steps are, not how good the decisions were. Keyed threats were dismissed in both runs: the callback threat and the replayed refund job on Refunds, and all three AI finds on Rebar's own design.

## AI cost

| Page | Cost | Source |
| --- | --- | --- |
| Refunds | $0.0452 | Forge logs, supplied by Pavan |
| Rebar's own design | $0.0642 | Forge logs, supplied by Pavan |
| Satchel | $0.0737 | Forge logs, supplied by Pavan |
| Event pipeline | $0.0617 | Forge logs, supplied by Pavan |
| KEP-277 | $0.0838 | Forge logs, supplied by Pavan |
| SSO | $0.0692 | Forge logs, supplied by Pavan |
| **Six pages** | **$0.3978** | Forge logs, supplied by Pavan; the six rows add up to the same number |

The models are Claude Haiku plus Claude Sonnet. The logs are not in this repo, so only the sum was checked.
