/**
 * Reads whether a sentence states a control as in place. When in doubt it
 * says no, so the threat stays on the draft for a person to dismiss: a
 * spare draft threat costs a click, a hidden one costs the review. The
 * sentence is judged up to any result clause after the control
 * ("..., so a refund can never exceed it"), because a table row
 * ("Rate limiting: not yet") or an aside ("for now") can carry the
 * negation far from the control.
 */

/** Plans and doubts aren't controls. */
const UNSETTLED =
  /(?<!\b(refunds?|requests?|payments?|orders?|charges?|transactions?) )\bin progress\b|\bfuture\b(?!\s+(reference|load|traffic|requests?)\b)|\b(later|eventually|tbd|todo|someday|yet|for now|should|could|consider\w*|recommend\w*|optional|out of scope|deferred|open question|roadmap|to be added|will (be )?add(ed)?|needs? to be|unclear)\b/i;

/** A question isn't a control either. */
const QUESTION = /\?\s*$/;

/** Phrases with a negative word that still state a control. */
const STILL_A_CONTROL: readonly RegExp[] = [
  // "audit records can't be edited", "the secret is never shared"
  /(\b(not|never|cannot)|n't)\s+(\w+\s+)?(be\s+|been\s+)?(edit|delet|chang|modif|alter|remov|bypass|skipp?|forg|overwrit|disabl|shar|expos|leak|reus)\w*\b/gi,
  // "no one can approve their own request"
  /\b(no one|nobody|can't|cannot|can not|can never)\s+(can\s+)?approve\s+(their|his|her)\s+own\b/gi,
  // "with no exceptions", "never accepts more than 100 calls"
  /\b(with no exceptions?|without exception|never (accepts?|allows?) more than)\b/gi,
];

/** "Never processed" and the like turn a request away. */
const NEGATED_ACCEPT =
  /(\b(not|never)|n't)\s+(\w+\s+)?(be\s+|been\s+)?(process(es|ed)?|accept(s|ed)?|trust(s|ed)?|act(s|ed)? on)\b/gi;

/** "Requests that don't carry a signature" names what lacks the control. */
const NEGATED_HAVE =
  /(\b(do|does|did)\s+not|n't)\s+(carry|have|include|contain|send|bear)\b/gi;

/** Any of these left in the sentence means the control isn't in place. */
const ABSENT =
  /\b(not|never|cannot|no longer|neither|nor|nothing|nobody|none|n\/a|disabled|skipped|removed|turned off|switched off|but only|client[- ]side)\b|n't\b|\b(in|on|by) the (app|client|browser|front ?end|ui|mobile app)\b(?!('s)?\s+(server|backend|service|middleware))|\bthe (app|client|browser) (checks|validates|verifies|compares)\b/i;

/** A result or "which" clause after the control doesn't change it. */
const AFTERTHOUGHT = /,\s*(so|which)\b|\sso that\s|,\s*not\s+(in|on|by)\s/i;

/** A plan anywhere in the sentence, a trailing "which" clause included. */
const PLANNED =
  /\bplanned\b|\bplans? (to|for)\b|\b(we|they|team) plans?\b|(\b(is|are)\s+(still\s+)?|:\s*)pending\b|\bfuture (release|version|phase|sprint|work|enhancement)\b/i;

/** Where one claim ends and the next begins. */
const CLAUSE_BREAK = /[,;:]|\s(?:but|so|and|although|though|while|whereas)\s/gi;

/** Words that say the control is missing, unless the claim rejects. */
const QUALIFIER =
  /\b(no(?!\s+one\b)|lacks?|lacking|missing|without|unsigned|absent)\b/i;

/** The claim turns away what lacks the control. */
const REJECTION =
  /\b(rejected|refused|dropped|denied|blocked|discarded|ignored|turned away|rejects?|refuses?|drops?|denies|deny|blocks?|discards?|ignores?)\b/i;

/**
 * Whether a sentence states a control as in place.
 *
 * @param control The rule's control pattern.
 * @param text One sentence.
 * @returns True when the sentence names the control with no negation,
 *   plan or doubt, and names it as missing only in a claim that also
 *   rejects what lacks it.
 */
export function statesControl(control: RegExp, text: string): boolean {
  const match = new RegExp(control.source, control.flags.replace("g", "")).exec(
    text,
  );
  if (match === null || QUESTION.test(text)) {
    return false;
  }
  const end = match.index + match[0].length;
  const cut = AFTERTHOUGHT.exec(text.slice(end));
  const scope = cut === null ? text : text.slice(0, end + cut.index);
  if (PLANNED.test(text) || UNSETTLED.test(scope)) {
    return false;
  }
  const plain = rewrite(scope);
  if (ABSENT.test(plain)) {
    return false;
  }
  if (!QUALIFIER.test(plain)) {
    return true;
  }
  const claim = rewrite(claimAround(scope, match.index, end));
  return REJECTION.test(claim);
}

function rewrite(text: string): string {
  return STILL_A_CONTROL.reduce(
    (sentence, phrase) => sentence.replace(phrase, " "),
    text,
  )
    .replace(NEGATED_ACCEPT, " rejected ")
    .replace(NEGATED_HAVE, " without ");
}

function claimAround(text: string, start: number, end: number): string {
  let from = 0;
  let to = text.length;
  for (const found of text.matchAll(CLAUSE_BREAK)) {
    const breakStart = found.index;
    const breakEnd = breakStart + found[0].length;
    if (breakEnd <= start) {
      from = breakEnd;
    } else if (breakStart >= end) {
      to = breakStart;
      break;
    }
  }
  return text.slice(from, to);
}
