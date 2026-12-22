import type { Sentence, Threat } from "../api/types";
import { RULES, type Rule } from "./rules";
import { statesControl } from "./control";
import { bySeverity, severityOf } from "./severity";

/** A threat cites at most this many sentences, so cards stay short. */
const MAX_SOURCES = 3;

/** Splits a sentence where a contrast starts a new claim. */
const BUT_CLAUSE = /;|,?\s+but\s+/i;

/** A clause that points back at the subject: "only tokenized", "they are". */
const REFERS_BACK =
  /^\s*only\b|^\s*each one\b|\b(it|they|them|these|those)\b|\bthe (stored|saved|kept) \w+/i;

/** Words a clause may open with before its safeguard: "salted and hashed". */
const LEAD_IN = /^\s*(\S+\s+)?((and|or)\s+)?/i;

/** A preposition or article a caught part name may open with: "on screen". */
const NOT_A_NAME =
  /^(?:on|in|at|from|to|the|a|an|of|for|with|by|into|onto|via|through|over|under|within|inside|across|per|upon)\s+/i;

/**
 * Runs the rule pack over a page. Each rule yields at most one threat,
 * citing the sentences that matched it.
 *
 * @param sentences The page's numbered sentences.
 * @param rules The rules to apply. Defaults to the built-in pack.
 * @returns Threats, most severe first.
 */
export function applyRules(
  sentences: readonly Sentence[],
  rules: readonly Rule[] = RULES,
): Threat[] {
  return rules
    .flatMap((rule) => {
      if (hasControl(rule, sentences)) {
        return [];
      }
      const cited = sentences
        .filter(
          ({ text }) => matches(rule, text) && namedPart(rule, text) !== "",
        )
        .slice(0, MAX_SOURCES);
      return cited.length > 0 ? [toThreat(rule, cited)] : [];
    })
    .sort((a, b) => bySeverity(a.severity, b.severity));
}

function hasControl(rule: Rule, sentences: readonly Sentence[]): boolean {
  const { control } = rule;
  return (
    control !== undefined &&
    sentences.some(({ text }) => statesControl(control, text))
  );
}

/**
 * A sentence matches a rule when one of its clauses matches every
 * pattern and isn't ruled out, and no modifier clause rules it out. A
 * modifier lacks the rule's subject and either points back at it or
 * opens with the safeguard. "We store card numbers, but only tokenized"
 * doesn't fire; "we store card numbers, but audit logs are hashed" does.
 */
function matches(rule: Rule, text: string): boolean {
  const { when, unlessSentence } = rule;
  const [subject] = when;
  const fits = (part: string): boolean =>
    when.every((pattern) => pattern.test(part));
  if (unlessSentence === undefined) {
    return fits(text);
  }
  const parts = text.split(BUT_CLAUSE);
  return (
    parts.some((part) => fits(part) && !unlessSentence.test(part)) &&
    !parts.some(
      (part) =>
        !(subject?.test(part) ?? false) && modifies(part, unlessSentence),
    )
  );
}

function modifies(part: string, safeguard: RegExp): boolean {
  const found = safeguard.exec(part);
  if (found === null) {
    return false;
  }
  const leadIn = LEAD_IN.exec(part)?.[0].length ?? 0;
  return REFERS_BACK.test(part) || found.index <= leadIn;
}

/**
 * The part a sentence names for a rule with `partFrom`, without leading
 * prepositions and articles: "on screen" is "screen". Empty when nothing
 * but those words was caught, so the sentence names no part; undefined
 * when the rule has no `partFrom` or the sentence doesn't match it.
 */
function namedPart(rule: Rule, text: string): string | undefined {
  const named = rule.partFrom?.exec(text)?.[1];
  if (named === undefined) {
    return undefined;
  }
  let name = named.trim().replace(/\s+/g, " ");
  while (NOT_A_NAME.test(name)) {
    name = name.replace(NOT_A_NAME, "");
  }
  return NOT_A_NAME.test(`${name} `) ? "" : name;
}

/** The part as the first cited sentence names it, else the rule's own. */
function partOf(rule: Rule, cited: readonly Sentence[]): string {
  const name = namedPart(rule, cited[0]?.text ?? "");
  if (name === undefined || name === "") {
    return rule.part;
  }
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function toThreat(rule: Rule, cited: readonly Sentence[]): Threat {
  return {
    id: rule.id,
    part: partOf(rule, cited),
    stride: rule.stride,
    title: rule.title,
    attackStory: [...rule.attackStory],
    likelihood: rule.likelihood,
    impact: rule.impact,
    severity: severityOf(rule.likelihood.level, rule.impact.level),
    source: cited.map(({ sid }) => sid),
    mitigation: rule.mitigation,
    acceptanceCriteria: [...rule.acceptanceCriteria],
    origin: "rule",
  };
}
