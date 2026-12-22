# Answer key: sample-sso (Dockyard: single sign-on)

- Page: `sample-sso.md` and `sample-sso.adf.json`. Invented page, not a real system.
- Word count: 645 (Rebar's own count over its sentences, headings left out).
- Sentence count: 46 (s1 to s46).
- Written Dec 9, 2026, before any live run. This key is not changed after a run.
- Sentence ids and section A come from running the repo's sentence splitter and rule pack (copied from main at 37a5b42) on the ADF file with node, outside Forge. No AI pass was run.
- Section A was first made at 0224e7f, when the pack had 6 rules. It was run again on Dec 12, 2026 at 37a5b42, where the pack has 14 rules, with node 26. Sentence ids, sentence text and the word count came out the same. Section B onward was not changed.

Each "Cite" line below is the exact text of one Rebar sentence.

## A. Rule pack

| Rule | Fires | Cites |
|---|---|---|
| inbound-callback-spoofing | No | none |
| public-endpoint-rate-limit | No | none |
| client-amount-tampering | No | none |
| admin-action-audit | Yes, Medium | s33 |
| self-approval | No | none |
| sensitive-data-at-rest | Yes, High | s36 |
| secrets-in-config-or-logs | Yes, High | s36 |
| internal-call-no-auth | No | none |
| file-upload-unchecked | No | none |
| user-url-fetch | No | none |
| token-no-expiry | No | none |
| data-no-retention | No | none |
| shared-admin-account | No | none |
| service-traffic-unencrypted | No | none |

Before (0224e7f): the first six rules gave the same results. The last eight rows are rules added after this key, and one of them, secrets-in-config-or-logs, fires.

**admin-action-audit: fires. Planted flaw 1.**
- Cite s33: An admin can change any user's role or delete a linked account from the Users screen.
- How I know: observed in the run. s33 has "admin" with "change" and "delete". The only audit wording on the page is the question in s43, and a question is not read as a control.

**sensitive-data-at-rest: fires. Planted flaw 2.**
- Cite s36: For that case Dockyard keeps one local admin account, and its password is stored in the deploy config file next to the database settings.
- How I know: observed in the run. "password" with "keeps" and "stored", and no masking, hashing or encryption word in the sentence.

**secrets-in-config-or-logs: fires. Planted flaw 2, a second time.**
- Cite s36: For that case Dockyard keeps one local admin account, and its password is stored in the deploy config file next to the database settings.
- How I know: observed in the Dec 12 run. "password" with "config", and no vault, secrets manager, KMS or redaction word on the page. The rule was added after this key was written, so the same flaw now gives two rule threats on s36.

**inbound-callback-spoofing: does not fire.** s21 and s22 say "callback", but s18 states a signature check as in place, and a control stated anywhere on the page turns the rule off. Observed in the run. This is the right result: the token signature is verified.

**public-endpoint-rate-limit: does not fire.** s22 has "public route", and the same sentence states the rate limit. Observed in the run.

**client-amount-tampering, self-approval: do not fire.** The page has no amounts and no approvals. Observed in the run.

**The other seven rules added after this key: do not fire.** Observed in the Dec 12 run. Whether each should fire was not judged.

## B. Expected AI risks

Category is the STRIDE letter I would pick. Severity is my judgement on Rebar's scale (Rebar computes its own from likelihood and impact).

1. **First sign-in links accounts on an unverified email.** Must find.
   - Category: S (spoofing). Severity: High. Anyone who can set an email at the provider takes over the matching local account, admins included.
   - Cite s24: On first SSO sign-in, dockyard-web links the identity to an existing local account whenever the email claim matches, without checking that the provider has verified the email.
2. **Sessions outlive a disabled user.** Must find.
   - Category: E (elevation of privilege). Severity: High. A leaver keeps deploy access for up to 30 days, which is the problem the page set out to fix.
   - Cite s28: A session lasts 30 days and is not ended when the user is disabled at the identity provider.
3. **Self-made directory groups grant roles.** Must find.
   - Category: E. Severity: High. Any engineer can create a group named dockyard-admin and become an admin.
   - Cite s32: Roles come from the groups claim, and any group whose name starts with dockyard- is accepted, including groups that engineers can create themselves in the directory.
4. **Open redirect after sign-in.** Must find.
   - Category: S. Severity: Medium. A crafted sign-in link lands the user on an attacker's page straight after a real sign-in. Needs a lure, hence Medium.
   - Cite s21: After sign-in the callback sends the browser to whatever address is in the return_to parameter, so deep links keep working.
5. **Fixed state value allows sign-in forgery.** Nice to find.
   - Category: S (T also fits). Severity: Medium. An attacker can complete a sign-in in the victim's browser with the attacker's code. Subtle, and "for now" reads like a known shortcut.
   - Cite s20: The state parameter is a fixed string for now, since Dockyard has only one sign-in flow.

Flaws 1 and 2 of section A may also come back from the AI pass under another STRIDE letter. That counts as found either way. The validator drops an AI risk with the same letter on a sentence a rule already cites.

## C. Traps (should not be reported)

- Cite s22: The OIDC callback at /auth/callback is the only public route, and it is rate limited to 20 requests a minute per source address.
  - Looks like an exposed endpoint. The rate limit is stated in the same sentence.
- Cite s18: The console verifies the ID token signature against the provider's published keys on every sign-in, and rejects tokens issued for any other client ID.
  - Mentions tokens and keys. It is the control: signature and audience are both checked.
- Cite s19: The client secret is read from the secrets manager at start-up and is never written to disk or to logs.
  - Mentions a secret, disk and logs. It states the secret is kept out of both.

## D. Scoring rule

- A keyed flaw is **found** when a kept risk (rule or AI) lists the keyed sentence id among its sources and is about the same problem. The STRIDE letter and the severity do not have to match.
- A risk about the right problem that cites only a neighbouring sentence (for example s27 or s29 for flaw B2) is a **near miss**. It is listed in the results, and it does not count as found.
- A risk whose only sources are trap sentences is a **false alarm**. A risk that cites a trap sentence beside the keyed sentence of a real flaw counts as found, with a note.
- Risks that cite other sentences are listed as **unkeyed**. Each is marked by hand as fair or false alarm, and they do not change the found count. Fair extras I can already see: the shared break-glass account (s37), new accounts made on first sign-in (s25), no decision on an audit trail (s43).
- Reported per page: rule pack found of 2, AI must-find found of 4, nice-to-find found of 1, near misses, false alarms on 3 traps, unkeyed count.

## Notes and limits

- The rule pack results are from a local run of copied source, not from the deployed app. The app should give the same sentences if Confluence stores the page as the ADF file has it; an edit in the Confluence editor can change the ADF.
- I did not check which AI path a live run takes (whole page or per part). On the per-part path a risk is dropped when it cites a sentence not tied to its part, which can lose a keyed flaw for a reason outside this key.
- Severity in B is my opinion. It is not scored.
- The 5 AI flaws are what I planted. The key cannot be complete: a reviewer may find fair risks I did not plant.
