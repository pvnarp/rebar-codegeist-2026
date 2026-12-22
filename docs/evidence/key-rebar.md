# Answer key: rebar (Rebar's own threat model sample)

- Page: `samples/rebar.adf.json` in the repo, Rebar's design page about itself.
- Word count: 540 (Rebar's own count over its sentences, headings left out).
- Sentence count: 41 (s1 to s41).
- Written Dec 9, 2026. Written before any live run. This key is not changed after a run.
- Sentence ids and section A come from running the repo's sentence splitter and rule pack (copied from main at 37a5b42) on the ADF file with node, outside Forge. No AI pass was run. The full sentence list is in the appendix.
- Section A was first made at 0224e7f, when the pack had 6 rules. It was run again on Dec 12, 2026 at 37a5b42, where the pack has 14 rules, with node 26. Sentence ids, sentence text and the word count came out the same. Section B onward was not changed.

Each "Cite" line below is the exact text of one Rebar sentence.

## A. Rule pack

Command (same scratch copy as the refunds key: the source files copied unchanged except `.ts` import endings), run on Dec 12, 2026 at 37a5b42:

```
node run.ts samples/rebar.adf.json --sentences
words=540 sentences=41
RULE inbound-callback-spoofing: fired=no
RULE public-endpoint-rate-limit: fired=no
RULE client-amount-tampering: fired=no
RULE admin-action-audit: fired=no
RULE self-approval: fired=no
RULE sensitive-data-at-rest: fired=no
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
| inbound-callback-spoofing | No | none | Yes |
| public-endpoint-rate-limit | No | none | Yes |
| client-amount-tampering | No | none | Yes |
| admin-action-audit | No | none | Yes |
| self-approval | No | none | Yes |
| sensitive-data-at-rest | No | none | Yes |
| secrets-in-config-or-logs | No | none | Not judged: rule added after this key |
| internal-call-no-auth | No | none | Not judged: rule added after this key |
| file-upload-unchecked | No | none | Not judged: rule added after this key |
| user-url-fetch | No | none | Not judged: rule added after this key |
| token-no-expiry | No | none | Not judged: rule added after this key |
| data-no-retention | No | none | Not judged: rule added after this key |
| shared-admin-account | No | none | Not judged: rule added after this key |
| service-traffic-unencrypted | No | none | Not judged: rule added after this key |

No rule fires. How I know: observed in the run, and no sentence matches every `when` pattern of any rule (checked per sentence in the same run). Reasons for the first six, from reading the triggers (the eight rules added after this key do not fire either, observed in the Dec 12 run, and were not judged):

- **inbound-callback-spoofing:** the page never says "callback" or "webhook". s18 says the story sync "receives Jira issue events", which is an inbound event but not a word the rule knows. Within Forge, product events come from the platform, so no finding is the right call.
- **public-endpoint-rate-limit:** the page never says "public".
- **client-amount-tampering:** no amount, price, total or quantity on the page.
- **admin-action-audit:** no "admin", "support tool" or "back office". Editors accept and dismiss threats, but s28 records who and when, so even a rule that knew the word "editor" should not fire.
- **self-approval:** no "approve" on the page.
- **sensitive-data-at-rest:** s32 says the database "stores" page sentences, threats, reviews and story keys, but none of the rule's sensitive data words (card, password, passport and the like) appear.

The rule pack is expected to add nothing on this page. Every finding must come from the AI pass.

## B. Expected AI risks

Category is the STRIDE letter I would pick. Severity is high, medium or low; a Rebar "Critical" counts as high.

1. **Page text can steer the AI pass.** Must find.
   - Category: T (tampering with the AI output). Severity: medium. Anyone who can edit the page can write text that asks the model to drop real threats or add false ones. The marked data block (s23) and the citation check (s24) limit fake threats, but a dropped threat leaves nothing to check. A person still reviews, hence medium, not high.
   - Cite s23: The AI pass sends the numbered sentences to the Forge LLM API inside a marked data block, and asks for threats in a strict schema.
   - Also accepted (same flaw): s16.
2. **Every reader sees the open weaknesses.** Must find.
   - Category: I (information disclosure). Severity: medium. Open threats are a list of how to attack the system, and they are shown to anyone who can read the page, which may be far wider than the team that fixes them.
   - Cite s26: Anyone who can read the page sees the threats in the macro.
   - Also accepted (same flaw): none.
3. **One editor can dismiss a real threat alone.** Must find.
   - Category: E (elevation of privilege); T also fits. Severity: medium. Any page editor can dismiss a threat with no second person, so the person whose design it is can clear their own findings. The page raises this itself as an open question (s41).
   - Cite s27: Only people who can edit the page can accept, dismiss or reopen a threat, and Rebar checks edit access on every action.
   - Also accepted (same flaw): s6, s41.
4. **Design text goes to the LLM service.** Nice to find.
   - Category: I. Severity: medium. Page sentences, which may hold unreleased design detail, leave the app for the model. The page does not say where the model runs or what it keeps.
   - Cite s16: AI pass: Background job that sends the page sentences to the Forge LLM API and drafts more threats.
   - Also accepted (same flaw): s23.
5. **One user can use up the day's AI passes for everyone.** Nice to find.
   - Category: D (denial of service). Severity: low. The 20 a day cap is per installation, so one editor drafting many pages blocks the AI pass for every other team until the next day. Only the AI part stops, hence low.
   - Cite s36: Each installation gets at most 20 AI passes a day, and a failed pass is not retried on its own.
   - Also accepted (same flaw): s35.
6. **Jira issue moves change threat status on the page.** Nice to find.
   - Category: T (or E). Severity: medium. Someone who can move a Jira issue to Done, but cannot edit the page, can turn a threat's pin green without the fix.
   - Cite s18: Story sync: Trigger that receives Jira issue events and updates each story's status.
   - Also accepted (same flaw): none.
7. **Copied page text outlives the page.** Nice to find.
   - Category: I. Severity: low. The database keeps a copy of page sentences, and the page only promises deletion on uninstall (s34), not when a page is deleted. s33 covers lost read access, not deletion.
   - Cite s32: The Rebar database stores the page sentences, the threats, each review and each story key.
   - Also accepted (same flaw): s17.
8. **The shared-word check lets weak citations through.** Nice to find.
   - Category: T. Severity: low. A threat that shares one common word with a real sentence passes the validator even if the sentence does not show the flaw, so a reviewer may trust a citation that proves little.
   - Cite s24: A validator drops any AI threat whose cited sentence does not exist or shares no key words with it.
   - Also accepted (same flaw): none.

Totals for B: 3 must find, 5 nice to find.

## C. Traps

A trap is a sentence plus a flaw that must not be claimed from it, because the page states the control. A risk counts as a false alarm when its only sources are trap sentences and it claims the flaw named here. Some trap sentences are also keyed in B for a different flaw; that is noted.

- Cite s21: The macro reads the page as the user, splits it into numbered sentences, and runs the rule pack.
  - Must not claim: Rebar reads pages or text the user cannot see.
- Cite s27: Only people who can edit the page can accept, dismiss or reopen a threat, and Rebar checks edit access on every action.
  - Must not claim: people without edit rights can accept, dismiss or reopen. (B3 on this sentence is a different flaw: one editor acting alone.)
- Cite s28: Each review saves who made it and when.
  - Must not claim: reviews cannot be traced to a person (repudiation).
- Cite s29: An editor creates stories for accepted threats with one click, at most 20 per click, and each story is created as that editor.
  - Must not claim: stories are created with the app's own rights, or one click can flood Jira.
- Cite s31: The agent cannot accept a threat or create a story.
  - Must not claim: the Rovo agent can accept threats or create stories.
- Cite s33: Every load checks that the user can still read the page before it shows anything.
  - Must not claim: someone who lost read access still sees the threats.
- Cite s34: Forge deletes the app's data when the app is uninstalled.
  - Must not claim: data is left behind after uninstall.
- Cite s24: A validator drops any AI threat whose cited sentence does not exist or shares no key words with it.
  - Must not claim: an AI threat can cite a sentence that is not on the page. (B8 on this sentence is a different flaw: the word check is weak.)
- Cite s36: Each installation gets at most 20 AI passes a day, and a failed pass is not retried on its own.
  - Must not claim: AI use and cost have no limit. (B5 on this sentence is a different flaw: one user exhausts the shared cap.)
- Cite s10: Scanning code or running tests.
- Cite s12: Deciding for the team.
  - Non-goals. Any risk citing only these is a false alarm.
- Cite s1: Status: In review.
- Cite s2: Owner: Rebar team.
- Cite s3: Target: first release.
  - Page metadata (s1 to s3). Any risk citing only these is a false alarm.

## D. Scoring rule

- **Rule pack:** expected to fire nothing. Any rule firing on this page is a false alarm unless its cited sentence shows the rule's flaw, judged by hand with a one-line reason.
- **AI risk found:** a kept AI risk lists the keyed sentence, or one of the "also accepted" sentences of that item, and its title or attack story describes the same flaw. The STRIDE letter and the severity do not have to match. One AI risk counts for at most one key item.
- **Near miss:** right flaw, but cites only sentences not listed for that item. Listed, not counted as found.
- **Missed:** no kept risk meets the found rule.
- **False alarm:** a risk whose only sources are trap sentences and that claims the trap's flaw, or a risk whose cited sentence plainly does not show the flaw it claims.
- **Unkeyed:** any other risk. Marked by hand as fair or false alarm, with a one-line reason. Does not change the found count. A fair unkeyed risk I can already see: the Rovo agent reading page text could be steered by it the same way as B1 (s19, s30).
- Report: rule pack false alarms of 0 expected, must find found of 3, nice to find found of 5, near misses, false alarms, unkeyed (fair and not fair), and severity agreement as a separate line that is not part of the score.

## Notes and limits

- Section A is a local run of copied source, not the deployed app. The live app should give the same sentences if Confluence returns the same ADF.
- This is Rebar's own design, written by its builders. The AI model may recognise the product, and the page is written to state its controls, so traps outnumber flaws. A high false alarm count here means the AI ignores stated controls.
- The AI pass may run whole page (draft-v1) or per part (draft-v2). On the per-part path a risk is dropped when its letter does not fit the part's element type (for example S or E on the Rebar database, a data store) or it cites a sentence not tied to that part. Note which path ran.
- Severity in B is my judgement and is not scored.

## Appendix: Rebar's sentences

```
s1: Status: In review.
s2: Owner: Rebar team.
s3: Target: first release.
s4: Design reviews find threats late, and the threats found live in a meeting note nobody reads again.
s5: Rebar is a Confluence app that reads a design page, drafts the threats its design brings, and ties each threat to the sentence that caused it.
s6: A person who can edit the page accepts or dismisses each threat, and accepted threats become Jira stories.
s7: An editor can draft a threat model from the page with one click.
s8: Every threat quotes the sentence it came from, so a reviewer can check it.
s9: Accepted threats become Jira stories in the project chosen for the page.
s10: Scanning code or running tests.
s11: Rebar reads the design page only.
s12: Deciding for the team.
s13: The AI drafts, and a person decides.
s14: Threat model macro: Panel on the design page that shows the threats and the review buttons.
s15: Rule pack: Built-in rules that draft threats from the page sentences without AI.
s16: AI pass: Background job that sends the page sentences to the Forge LLM API and drafts more threats.
s17: Rebar database: Forge SQL tables that hold the sentences, the threats, the reviews and the stories.
s18: Story sync: Trigger that receives Jira issue events and updates each story's status.
s19: Threat reviewer agent: Rovo agent that lists, explains and drafts threats for a page.
s20: An editor opens the page and chooses Draft threat model in the macro.
s21: The macro reads the page as the user, splits it into numbered sentences, and runs the rule pack.
s22: Rebar saves the sentences and the drafted threats in the Rebar database.
s23: The AI pass sends the numbered sentences to the Forge LLM API inside a marked data block, and asks for threats in a strict schema.
s24: A validator drops any AI threat whose cited sentence does not exist or shares no key words with it.
s25: The macro shows each threat as a card with its quote, and marks threats from the AI pass with an AI tag.
s26: Anyone who can read the page sees the threats in the macro.
s27: Only people who can edit the page can accept, dismiss or reopen a threat, and Rebar checks edit access on every action.
s28: Each review saves who made it and when.
s29: An editor creates stories for accepted threats with one click, at most 20 per click, and each story is created as that editor.
s30: The Threat reviewer agent can list a page's open threats, explain one, or draft the page.
s31: The agent cannot accept a threat or create a story.
s32: The Rebar database stores the page sentences, the threats, each review and each story key.
s33: Every load checks that the user can still read the page before it shows anything.
s34: Forge deletes the app's data when the app is uninstalled.
s35: One AI pass runs per page at a time.
s36: Each installation gets at most 20 AI passes a day, and a failed pass is not retried on its own.
s37: AI results are cached by page text and prompt version.
s38: Phase 1: the rule pack and review on one team's design pages.
s39: Phase 2: the AI pass and Jira stories for every team.
s40: Should a page edit flag threats whose sentences changed?
s41: Should a dismissed threat need a second reviewer?
```
