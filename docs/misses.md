# What Rebar missed

The 21 AI threats in the answer keys that Rebar did not find in the Dec 19, 2026 run: 13 must find and 8 nice to find. The rule pack missed none of its 14. The scores are in [evidence/results.md](evidence/results.md).

"Key line" is where the threat is named in its key, then the line with the sentence it should cite.

**Read the reasons with care.** The evidence is one list of threats per page, with one quote each. It does not show what the AI drafted and Rebar's checks dropped. Where a reason is given it is a guess from that list, the key, or the prompt, and none was tested. "Unknown" means nothing points to a cause. Comparing the raw AI output with the kept threats, over several runs, would settle most of these. That has not been done.

## Refunds

The card for this run says 5 AI drafts failed Rebar's checks ([screenshot](images/threat-model-card.png)). Any of these three could be among them.

| Missed threat | Level | Key line | Likely reason |
| --- | --- | --- | --- |
| Approval limit dodged by splitting a refund (B1) | Must find | [`key-refunds.md:92`](evidence/key-refunds.md), cite at 94 | Guess: the sentence states a control, the $200 approval, and the prompt says to leave out threats the page already handles. Seeing the flaw means thinking past that control. |
| Payment details kept for seven years (B3) | Nice to find | [`key-refunds.md:100`](evidence/key-refunds.md), cite at 102 | Unknown. No listed threat quotes the retention sentence. |
| Admin screen access is not described (B4) | Nice to find | [`key-refunds.md:104`](evidence/key-refunds.md), cite at 106 | Guess: the flaw is something the page leaves out, and the prompt asks for a sentence that shows the weakness. |

## Rebar's own design

Rebar listed 16 AI threats here, which is the most one AI pass may keep (`MAX_AI_THREATS` in `prompts/draft-v1.ts`). So the cap may have pushed some of these five out. Ten of the 16 are false alarms.

| Missed threat | Level | Key line | Likely reason |
| --- | --- | --- | --- |
| Every reader sees the open weaknesses (B2) | Must find | [`key-rebar.md:73`](evidence/key-rebar.md), cite at 75 | Near miss. Rebar raised a too wide audience, but quoted the database sentence (s17), not the one about readers (s26). The Rovo answer shows only the first quote, so s26 may be cited and not shown. |
| One editor can dismiss a real threat alone (B3) | Must find | [`key-rebar.md:77`](evidence/key-rebar.md), cite at 79 | Guess: the sentence states a control, the edit check. Rebar did quote it, for a trap claim about people who are not editors. |
| One user can use up the day's AI passes for everyone (B5) | Nice to find | [`key-rebar.md:85`](evidence/key-rebar.md), cite at 87 | Guess: the sentence reads as a control, the daily cap, and the prompt says to leave those out. |
| Jira issue moves change threat status on the page (B6) | Nice to find | [`key-rebar.md:89`](evidence/key-rebar.md), cite at 91 | Rebar quoted the right sentence for another flaw, forged events. Why it chose that one is unknown. |
| Copied page text outlives the page (B7) | Nice to find | [`key-rebar.md:93`](evidence/key-rebar.md), cite at 95 | Unknown. Three listed threats are about the database, and none is about how long data is kept. |

## Satchel

| Missed threat | Level | Key line | Likely reason |
| --- | --- | --- | --- |
| Link tokens can be guessed (B1) | Must find | [`key-file-sharing.md:55`](evidence/key-file-sharing.md), cite at 57 | Unknown. No listed threat quotes the token sentence. This is the only Critical threat in this key. |
| Files are served before they are scanned (B2) | Must find | [`key-file-sharing.md:58`](evidence/key-file-sharing.md), cite at 60 | Unknown. Rebar quoted the sentence just before it (s15), for another flaw. |
| Uploads open inline on the portal domain with an uploader-chosen type (B4) | Must find | [`key-file-sharing.md:64`](evidence/key-file-sharing.md), cite at 66 | Unknown. Both preview worker threats quote a nearby sentence (s28), not this one. |

## Event pipeline

| Missed threat | Level | Key line | Likely reason |
| --- | --- | --- | --- |
| One broker user for every service, with read and write on all topics (B1) | Must find | [`key-event-pipeline.md:55`](evidence/key-event-pipeline.md), cite at 57 | Unknown. Rebar found the related password in the wiki (B4) and calls it shared, but no listed threat quotes the sentence about the broker user. |
| Replays double count orders (B3) | Must find | [`key-event-pipeline.md:61`](evidence/key-event-pipeline.md), cite at 63 | Guess: the key says this flaw needs no attacker, and the prompt asks for the steps an attacker takes. |
| Events that fail to parse vanish with no record (B5) | Nice to find | [`key-event-pipeline.md:67`](evidence/key-event-pipeline.md), cite at 69 | Guess: like B3, it needs no attacker. The one threat on the enricher quotes the sentence before it (s16). |

## KEP-277

| Missed threat | Level | Key line | Likely reason |
| --- | --- | --- | --- |
| A custom security context lets an ephemeral container escalate (B2) | Must find | [`key-kep-277.md:75`](evidence/key-kep-277.md), cite at 77 | Guess: the keyed sentence is only "This is now explicitly allowed.", and the key warns at line 79 that a threat citing it alone can fail the shared-word check. |
| No limit on ephemeral containers, and they can get a pod evicted (B4) | Must find | [`key-kep-277.md:84`](evidence/key-kep-277.md), cite at 86 | Unknown. No listed threat is about running out of resources, though the sentence says it plainly. |
| A debug container can read the target pod's data (B5) | Nice to find | [`key-kep-277.md:88`](evidence/key-kep-277.md), cite at 90 | Guess: the keyed sentence does not mention data. Seeing the flaw takes knowledge of how pods share storage. |

## SSO

| Missed threat | Level | Key line | Likely reason |
| --- | --- | --- | --- |
| Sessions outlive a disabled user (B2) | Must find | [`key-sso.md:60`](evidence/key-sso.md), cite at 62 | Near miss. Rebar said sign-out is the only way to end a session, but quoted s30, not s28. The Rovo answer shows only the first quote, so s28 may be cited and not shown. |
| Self-made directory groups grant roles (B3) | Must find | [`key-sso.md:63`](evidence/key-sso.md), cite at 65 | Unknown. No listed threat quotes the groups sentence. |
| Open redirect after sign-in (B4) | Must find | [`key-sso.md:66`](evidence/key-sso.md), cite at 68 | Unknown. One listed threat is about a redirect, but the one to the provider (s16). |
| Fixed state value allows sign-in forgery (B5) | Nice to find | [`key-sso.md:69`](evidence/key-sso.md), cite at 71 | Unknown. The key calls it subtle. |
