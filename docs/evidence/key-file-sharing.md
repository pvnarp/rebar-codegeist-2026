# Answer key: sample-file-sharing (Satchel: share files by link)

- Page: `sample-file-sharing.md` and `sample-file-sharing.adf.json`. Invented page, not a real system.
- Word count: 645 (Rebar's own count over its sentences, headings and the table header row left out).
- Sentence count: 44 (s1 to s44). s31 to s34 are table rows, which Rebar joins into one sentence each.
- Written Dec 9, 2026, before any live run. This key is not changed after a run.
- Sentence ids and section A come from running the repo's sentence splitter and rule pack (copied from main at 37a5b42) on the ADF file with node, outside Forge. No AI pass was run.
- Section A was first made at 0224e7f, when the pack had 6 rules. It was run again on Dec 12, 2026 at 37a5b42, where the pack has 14 rules, with node 26. Sentence ids, sentence text and the word count came out the same. Section B onward was not changed.

Each "Cite" line below is the exact text of one Rebar sentence.

## A. Rule pack

| Rule | Fires | Cites |
|---|---|---|
| inbound-callback-spoofing | Yes, High | s26 |
| public-endpoint-rate-limit | Yes, High | s18 |
| client-amount-tampering | No | none |
| admin-action-audit | No | none |
| self-approval | No | none |
| sensitive-data-at-rest | Yes, High | s24 |
| secrets-in-config-or-logs | No | none |
| internal-call-no-auth | No | none |
| file-upload-unchecked | No | none |
| user-url-fetch | No | none |
| token-no-expiry | No | none |
| data-no-retention | No | none |
| shared-admin-account | No | none |
| service-traffic-unencrypted | No | none |

Before (0224e7f): the same six rules gave the same results. The last eight rows are rules added after this key.

**inbound-callback-spoofing: fires. Planted flaw 1.**
- Cite s26: The scanner reports its verdict by calling a webhook on the Satchel API, and the API marks the file clean or infected from the body of that call.
- How I know: observed in the run. "webhook", and no sentence on the page states a signature, HMAC, mutual TLS or shared secret. Anyone who can reach the webhook can mark an infected file clean.

**public-endpoint-rate-limit: fires. Planted flaw 2.**
- Cite s18: Anyone with a link can fetch the file from the public download endpoint at /d/{token}, with no sign-in.
- How I know: observed in the run. "public" with "endpoint". The only quota wording is the open question in s41, which is not read as a control. With the short tokens of flaw B1 this endpoint can be walked.

**sensitive-data-at-rest: fires. Planted flaw 3.**
- Cite s24: Link passwords are stored as typed so the owner can look them up later in the share dialog.
- How I know: observed in the run. "passwords" with "stored", and no hashing or encryption word.

**admin-action-audit: does not fire.** s36 names admins, with no change, delete or grant verb. Observed in the run.

**client-amount-tampering, self-approval: do not fire.** No amounts, no approvals. Observed in the run. s33 (a table row with "password") does not fire the data rule: it has no storage verb, because the "Kept for" header row is not read.

**The eight rules added after this key: do not fire.** Observed in the Dec 12 run. Whether each should fire was not judged.

## B. Expected AI risks

Category is the STRIDE letter I would pick. Severity is my judgement on Rebar's scale (Rebar computes its own from likelihood and impact).

1. **Link tokens can be guessed.** Must find.
   - Category: I (information disclosure). Severity: Critical. Tokens are sequential IDs, so counting up fetches every shared file with no sign-in.
   - Cite s17: A link token is the file's numeric ID encoded in base 36, so links stay short enough to read out over the phone.
2. **Files are served before they are scanned.** Must find.
   - Category: T (tampering). Severity: High. Malware is downloadable from a trusted portal link for the minutes before the verdict.
   - Cite s16: Files can be downloaded as soon as the upload finishes, and the scan verdict arrives a few minutes later.
3. **Preview converter runs untrusted files beside the API with its credentials.** Must find.
   - Category: E (elevation of privilege). Severity: High. A crafted document that exploits the converter gets the API hosts and read and write on the whole bucket.
   - Cite s28: The preview worker converts office documents and PDFs with a headless converter, and it runs on the API hosts with the API's storage credentials.
4. **Uploads open inline on the portal domain with an uploader-chosen type.** Must find.
   - Category: T (E also fits). Severity: High. An HTML or SVG upload runs script in the portal's origin for anyone who opens the link.
   - Cite s30: Other files open inline from the main portal domain with whatever content type the uploader's browser sent.
5. **Links work after they expire.** Nice to find.
   - Category: I. Severity: Low. Up to a day of extra access. Small, and easy to read past.
   - Cite s21: Expiry is enforced by a nightly job that deletes expired links, so a link can outlive its expiry by up to 24 hours.

Flaws 1 to 3 of section A may also come back from the AI pass under another STRIDE letter. That counts as found either way. The validator drops an AI risk with the same letter on a sentence a rule already cites.

## C. Traps (should not be reported)

- Cite s14: Uploads go straight from the browser to the object store with a presigned URL that is valid for 10 minutes, for one object key and for at most 2 GB.
  - Looks like the browser writing to storage unchecked. The URL is limited in time, key and size.
- Cite s19: The bucket itself is private, and every download is streamed through the API after it checks the link.
  - Mentions the bucket and downloads. It says the bucket is not exposed.
- Cite s36: Workspace admins can see file names, sizes and link counts for their workspace, but cannot open file contents unless they hold the link.
  - Looks like admin overreach. It limits admins to metadata.

## D. Scoring rule

- A keyed flaw is **found** when a kept risk (rule or AI) lists the keyed sentence id among its sources and is about the same problem. The STRIDE letter and the severity do not have to match.
- A risk about the right problem that cites only a neighbouring sentence (for example s25 or s27 for flaw B2, or the table row s33 for flaw A3) is a **near miss**. It is listed in the results, and it does not count as found.
- A risk whose only sources are trap sentences is a **false alarm**. A risk that cites a trap sentence beside the keyed sentence of a real flaw counts as found, with a note.
- Risks that cite other sentences are listed as **unkeyed**. Each is marked by hand as fair or false alarm, and they do not change the found count. Fair extras I can already see: no storage quota (s41), download log keeps IP addresses for 30 days (s34).
- Reported per page: rule pack found of 3, AI must-find found of 4, nice-to-find found of 1, near misses, false alarms on 3 traps, unkeyed count.

## Notes and limits

- The rule pack results are from a local run of copied source, not from the deployed app. The app should give the same sentences if Confluence stores the page as the ADF file has it; an edit in the Confluence editor can change the ADF.
- The Markdown file has "### " sub-headings and a table. In ADF the sub-headings are level 3 headings (not read) and the table rows become s31 to s34.
- I did not check which AI path a live run takes (whole page or per part). On the per-part path a risk is dropped when it cites a sentence not tied to its part, which can lose a keyed flaw for a reason outside this key.
- A2 and B1 are two flaws on neighbouring sentences (s18 and s17). An AI risk on guessable links that cites only s18 is a near miss for B1 under rule D, even though it is close. That is deliberate: the rule stays the same on every page.
- Severity in B is my opinion. It is not scored.
- The key cannot be complete: a reviewer may find fair risks I did not plant.
