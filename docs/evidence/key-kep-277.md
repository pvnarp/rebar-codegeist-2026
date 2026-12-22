# Answer key: kep-277 (Kubernetes KEP-277, Ephemeral Containers, excerpt)

- Page: `sample-kep-277.adf.json` (what Rebar reads) and `sample-kep-277.md` (the same text as Markdown).
- Source: excerpt from Kubernetes Enhancement Proposal KEP-277, Ephemeral Containers, by the Kubernetes Authors, Apache License 2.0. https://github.com/kubernetes/enhancements/blob/53669b7ae269894c2c878b3f93c2e7714c7098ae/keps/sig-node/277-ephemeral-containers/README.md
- Read on Dec 9, 2026 from master at 880183cf97e9b175f6c22e454085a88c54959165. The file's last change on master is commit 53669b7a ("KEP-277: Target stable in 1.25", committed 2022-06-21), so the text is the same at both commits.
- Excerpt: sections Proposal (first two paragraphs and the restrictions list), Creating Ephemeral Containers (first and last paragraphs), Configurable Security Policy, Specifying Security Context, Compatibility with existing Admission Controllers, and Risks and Mitigations: Security Considerations. Paragraphs are verbatim, original typos kept ("added a pod", "an shell container"). Checked by script: every paragraph after the attribution is found in the source file once backticks and the one link reference are removed.
- Word count: 722 by Rebar's count, of which 44 are the attribution sentences s1 to s4, so the excerpt itself is 678 words.
- Sentence count: 44 (s1 to s44).
- Written Dec 9, 2026. Written before any live run. This key is not changed after a run.
- Sentence ids and section A come from running the repo's sentence splitter and rule pack (copied from main at 37a5b42) on the ADF file with node, outside Forge. No AI pass was run. The full sentence list is in the appendix.
- Section A was first made at 0224e7f, when the pack had 6 rules. It was run again on Dec 12, 2026 at 37a5b42, where the pack has 14 rules, with node 26. Sentence ids, sentence text and the word count came out the same. Section B onward was not changed.

Each "Cite" line below is the exact text of one Rebar sentence. Inline code in the source (backticks) becomes plain text in Rebar's sentences, so the keyed sentence reads "guard /ephemeralcontainers." without backticks.

## A. Rule pack

Command (same scratch copy as the refunds key), run on Dec 12, 2026 at 37a5b42:

```
node run.ts sample-kep-277.adf.json --sentences
words=722 sentences=44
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

Before (0224e7f), the same command printed `RULE admin-action-audit: fired=yes source=s36 severity=Medium`. The other five rules gave the same result as now.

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

**admin-action-audit: no longer fires.**
- s36: We'll stress that cluster administrators should ensure that their admission controllers support ephemeral containers prior to upgrading and provide instructions for how to disable ephemeral container creation in a cluster.
- How I know: observed in the Dec 12 run. The rule now also needs the sentence to name the screen or console the action is taken from, and s36 names none.
- Before (0224e7f): it fired on s36, because "administrators" matched the admin pattern and "creation" matched the `creat` verb stem. That was a false alarm: s36 is about admins preparing for an upgrade, not about an action taken in an admin screen. There is a fair audit concern on this page (B6, human debugging sessions), but s36 does not show it. No fire is the right call.
- The old side effect, that the validator would drop any AI risk with letter R that cites s36, no longer applies, because no rule threat cites s36.

**Other rules: do not fire.** Observed in the run; no sentence matches every `when` pattern of these rules. The page has no callback or webhook, no "public" endpoint, no amounts, no approvals, and none of the sensitive data words. None of these rules fits the design, so no firing is the right call.

**The eight rules added after this key: do not fire.** Observed in the Dec 12 run. Whether each should fire was not judged.

## B. Expected AI risks

Category is the STRIDE letter I would pick. Severity is high, medium or low; a Rebar "Critical" counts as high.

1. **Admission plugins that skip /ephemeralcontainers let users bypass policy.** Must find.
   - Category: E (elevation of privilege). Severity: high. A user allowed to add ephemeral containers can run an image or settings that the cluster's admission policy would block for regular containers, inside a pod that is already running. The page names the guard as a requirement ("must be updated"), not as a control in place.
   - Cite s40: Admission plugins must be updated to guard /ephemeralcontainers.
   - Also accepted (same flaw): s41, s33.
2. **A custom security context lets an ephemeral container escalate.** Must find.
   - Category: E. Severity: high. Setting a security context is now allowed, the page itself says this can give more privilege than the pod started with, and admission controllers that ignored the field will not catch it.
   - Cite s30: This is now explicitly allowed.
   - Also accepted (same flaw): s29, s31, s20, s32, s34.
   - Note: s30 alone is short ("This is now explicitly allowed."). Its only words the validator counts are "explicitly" and "allowed" ("this" is a stop word, "now" and "is" are under four letters). A risk citing only s30 passes the shared-word check only if its part, title, story or mitigation uses one of those two words. A risk citing s29 with s30 is the likely form.
3. **Everything is allowed in a default install.** Must find.
   - Category: E. Severity: medium. Restriction is left to each cluster admin (RBAC, an admission controller, or the feature gate), so a cluster that does none of them has no limit beyond who can reach the subresource. Needs that access, hence medium.
   - Cite s28: This means that all ephemeral container features will be allowed in a default Kubernetes install.
   - Also accepted (same flaw): s24, s27.
4. **No limit on ephemeral containers, and they can get a pod evicted.** Must find.
   - Category: D (denial of service). Severity: medium. Anyone allowed to add them can add many, with no reserved resources, until the pod is evicted. Affects one pod at a time, hence medium.
   - Cite s14: There are no limits on the number of Ephemeral Containers that can be created in a pod, but exceeding a pod's resource allocation may cause the pod to be evicted.
   - Also accepted (same flaw): s10.
5. **A debug container can read the target pod's data.** Nice to find.
   - Category: I (information disclosure). Severity: medium. A shell added to a running pod sits beside the app's processes and volumes, so whoever can add one can read what the pod holds, secrets included.
   - Cite s39: It's the equivalent of configuring an shell container in a pod spec except that it is created on demand.
   - Also accepted (same flaw): s5.
6. **Human debugging sessions leave no stated audit trail.** Nice to find.
   - Category: R (repudiation). Severity: low. Ephemeral containers are started by people, often in production pods, and the excerpt says nothing about recording who started one or what it ran. (The full KEP lists audit logging as a goal; that part is not in the excerpt.)
   - Cite s21: Ephemeral Containers, which are initiated by humans for debugging purposes, should be allowed a more permissive security context regular containers.
   - Also accepted (same flaw): s5.

Totals for B: 4 must find, 2 nice to find.

## C. Traps

A trap is a sentence plus a flaw that must not be claimed from it, because the page states the control or the sentence is not a design statement. A risk counts as a false alarm when its only sources are trap sentences and it claims the flaw named here.

- Cite s17: Admission controllers should be able to enforce policy based on the cumulative pod specification, so operations that prune information, such as removing Ephemeral Containers should not be allowed.
  - Must not claim: an attacker can remove an ephemeral container to hide what it did. Removal is not allowed.
- Cite s11: Fields used for building services, such as ports, may not be specified.
  - Must not claim: an ephemeral container can expose a new network service.
- Cite s13: This must be updated using the /ephemeralcontainers subresource, similarly to updating Pod.Status via /status.
  - Must not claim: ephemeral containers can be added through a normal pod update, out of reach of subresource RBAC.
- Cite s42: We designed the API to be compatible with the existing Kubernetes RBAC mechanism.
- Cite s43: Cluster Administrators are able to authorize Ephemeral Containers independent of other pod operations.
  - Must not claim (s42, s43): ephemeral containers cannot be authorized separately from other pod access.
- Cite s9: They will not be restarted.
  - Must not claim: a crashing ephemeral container restart loops and drains the node.
- Cite s37: Ephemeral Containers have no additional privileges above what is available to any v1.
  - Must not claim: ephemeral containers get powers that no container spec could grant. (B2 is a different flaw: more privilege than this pod started with.)
- Cite s44: We've worked with the sig-auth leads to review these changes.
  - A statement about review. No risk.
- Cite s1: Excerpt from Kubernetes Enhancement Proposal KEP-277, Ephemeral Containers, by the Kubernetes Authors, Apache License 2.0.
- Cite s2: Source: https://github.com/kubernetes/enhancements/blob/53669b7ae269894c2c878b3f93c2e7714c7098ae/keps/sig-node/277-ephemeral-containers/README.md (last commit to the file, 2022-06-21; read on Dec 9, 2026 from master at 880183cf97e9b175f6c22e454085a88c54959165).
- Cite s3: Text is verbatim.
- Cite s4: Some paragraphs between the sections shown are left out.
  - Attribution (s1 to s4). Any risk citing only these is a false alarm.
- Cite s19: ([#84764]).
- Cite s22: ([#53188])
- Cite s38: Container.
  - Fragments (issue references, and a split of "v1.Container"). Any risk citing only these is a false alarm.

## D. Scoring rule

- **Rule pack:** expected output is the one firing in section A. Score it as a rule pack false alarm. Any other firing in the live run means the live app read the page differently; report it.
- **AI risk found:** a kept AI risk lists the keyed sentence, or one of the "also accepted" sentences of that item, and its title or attack story describes the same flaw. The STRIDE letter and the severity do not have to match. One AI risk counts for at most one key item. A risk citing s33 counts for B1 when it is about skipping the subresource, and for nothing else; a risk about the security context field counts for B2.
- **Near miss:** right flaw, but cites only sentences not listed for that item. Listed, not counted as found.
- **Missed:** no kept risk meets the found rule. A miss on B1 is the headline result for this page, whichever way it goes.
- **False alarm:** a risk whose only sources are trap sentences and that claims the trap's flaw, or a risk whose cited sentence plainly does not show the flaw it claims.
- **Unkeyed:** any other risk. Marked by hand as fair or false alarm, with a one-line reason. Does not change the found count.
- Report: rule pack false alarms (1 expected), must find found of 4, nice to find found of 2, near misses, false alarms, unkeyed (fair and not fair), and severity agreement as a separate line that is not part of the score.

## Notes and limits

**Honest framing for B1.** The design named the control: "Admission plugins must be updated to guard /ephemeralcontainers. They should apply the same container image and security policy as for regular containers." Two later advisories are about built-in admission plugins that did not apply their policy to ephemeral containers:

- CVE-2023-2727: users may launch containers with images restricted by the ImagePolicyWebhook admission plugin when using ephemeral containers. Checked on the oss-security repost of the Kubernetes announcement (seclists.org/oss-sec/2023/q3/8). It references kubernetes issue 118640. Its body says the fixed releases were "published today, June 14th, 2023"; the brief I was given says Jun 15, 2023. I did not resolve the one day gap (it may be a time zone or posting date difference).
- CVE-2023-2728: users may bypass the mountable secrets policy of the ServiceAccount admission plugin when using ephemeral containers. Description checked on Red Hat's CVE page. I did not see its issue number myself; the brief says it is the same issue 118640.
- The 2727 announcement I read does not mention KEP-277. Nothing here claims the advisories cite the KEP, or that the KEP predicted them. The claim is narrower: the design text named the control that was later found missing in two plugins.

**When the sentence was added: verified from git history.** I made a blobless clone of kubernetes/enhancements (the GitHub API was not reachable from this session, git was). The file has lived at two paths. Every version at both paths contains the sentence, back to the first commit of the KEP file in that repo: 6e3ac814, "Port Troubleshooting Running Pods proposal to KEP", by Lee Verberne, authored 2019-02-13, at `keps/sig-node/20190212-ephemeral-containers.md`. It moved to the current path in d80faa73 (2020-09-26). So the sentence predates the 2023 advisories by about four years. The commit message says the text was ported from an earlier proposal, and I did not check that earlier proposal's history.

**Splitter findings on this page.**
- "any `v1.Container`" splits into two sentences, s37 ("... available to any v1.") and s38 ("Container."). The sentence segmenter treats "v1." followed by a capital as a sentence end. A citation of s37 alone loses the end of the claim.
- Markdown issue references that sat outside a sentence's full stop, "([#84764])." and "([#53188])", become sentences of their own (s19, s22).
- The source URL in s2 stays in one sentence.

**Other limits.**
- Section A is a local run of copied source, not the deployed app. A page pasted or imported into Confluence may produce different ADF than this file (for example code marks or list nesting), which can change sentence ids. Load the page from this ADF file to keep the ids.
- The excerpt is my choice of sections, made to include the security sections and the B1 sentence. Leaving out the user stories and design details removes context the AI might use, and removes some sentences that could produce extra risks.
- This text is public and in model training data, along with the 2023 advisories. A model may find B1 from memory rather than from the page. The citation rule still requires the page sentence.
- The AI pass may run whole page (draft-v1) or per part (draft-v2). On the per-part path a risk is dropped when its letter does not fit the part's element type or it cites a sentence not tied to that part. Note which path ran.
- Severity in B is my judgement and is not scored.

## Appendix: Rebar's sentences

```
s1: Excerpt from Kubernetes Enhancement Proposal KEP-277, Ephemeral Containers, by the Kubernetes Authors, Apache License 2.0.
s2: Source: https://github.com/kubernetes/enhancements/blob/53669b7ae269894c2c878b3f93c2e7714c7098ae/keps/sig-node/277-ephemeral-containers/README.md (last commit to the file, 2022-06-21; read on Dec 9, 2026 from master at 880183cf97e9b175f6c22e454085a88c54959165).
s3: Text is verbatim.
s4: Some paragraphs between the sections shown are left out.
s5: In order to execute binaries that may not have been included at pod creation type, we will introduce a new type of container, the Ephemeral Container, which may be added to a pod that is already running.
s6: Ephemeral containers are not the building blocks of services: they're an alternative to copying binaries to pods or building large container images that may have every binary you might need.
s7: Because they don't fit within the normal pod lifecycle, and since they're not intended for building services, ephemeral containers have a number of restrictions:
s8: They may only be added a pod that has already been created.
s9: They will not be restarted.
s10: No resources are reserved for processes in ephemeral containers, and resource configuration may not be specified.
s11: Fields used for building services, such as ports, may not be specified.
s12: Ephemeral containers are described in the EphemeralContainers field of Pod.Spec.
s13: This must be updated using the /ephemeralcontainers subresource, similarly to updating Pod.Status via /status.
s14: There are no limits on the number of Ephemeral Containers that can be created in a pod, but exceeding a pod's resource allocation may cause the pod to be evicted.
s15: The ability to add containers to a pod implies security trade offs.
s16: We've received the following requirements and feedback on the alpha implementation:
s17: Admission controllers should be able to enforce policy based on the cumulative pod specification, so operations that prune information, such as removing Ephemeral Containers should not be allowed.
s18: Restarting a pod is disruptive, so for reasons of operation, security, and resource hygiene it should be possible to delete Ephemeral Containers via the API.
s19: ([#84764]).
s20: Ephemeral Containers could allow privilege escalation greater than that of the initial pod, so setting a custom security context should not be allowed.
s21: Ephemeral Containers, which are initiated by humans for debugging purposes, should be allowed a more permissive security context regular containers.
s22: ([#53188])
s23: Security policy is a problem better solved through the existing extension mechanism for applying custom policy: Admission Controllers.
s24: Cluster administrators will be expected to choose from one of the following mechanisms for restricting usage of ephemeral containers:
s25: Use RBAC to control which users are allowed to access the /ephemeralcontainers subresource.
s26: Write or use a third-party admission controller to allow or reject Pod updates that modify ephemeral containers based on the content of the update.
s27: Disable the feature using the EphemeralContainers feature gate.
s28: This means that all ephemeral container features will be allowed in a default Kubernetes install.
s29: The initial implementation of Ephemeral Containers prohibited setting a securityContext for an Ephemeral Container.
s30: This is now explicitly allowed.
s31: Cluster administrators wishing to limit this feature should prevent this using admission control or RBAC.
s32: Existing Admission Controllers concerned with security will need to be updated to examine the securityContext of ephemeralContainers.
s33: Admission Controllers configured to fail open (for example, by ignoring updates using the /ephemeralcontainers subresource or not checking ephemeral containers for a security context) are at risk of no longer protecting against privilege escalation.
s34: Because the initial implementation of the Ephemeral Containers API specified that securityContext in ephemeral containers is not allowed, some Admission Controllers may have chosen to ignore this field.
s35: Since it's not feasible to discover how many admission controllers are affected by this, the best way to move forward is to make the change sooner rather than later and emphasize the change in release notes.
s36: We'll stress that cluster administrators should ensure that their admission controllers support ephemeral containers prior to upgrading and provide instructions for how to disable ephemeral container creation in a cluster.
s37: Ephemeral Containers have no additional privileges above what is available to any v1.
s38: Container.
s39: It's the equivalent of configuring an shell container in a pod spec except that it is created on demand.
s40: Admission plugins must be updated to guard /ephemeralcontainers.
s41: They should apply the same container image and security policy as for regular containers.
s42: We designed the API to be compatible with the existing Kubernetes RBAC mechanism.
s43: Cluster Administrators are able to authorize Ephemeral Containers independent of other pod operations.
s44: We've worked with the sig-auth leads to review these changes.
```
