import { createHash } from "node:crypto";
import { MAX_AI_THREATS } from "../../prompts/draft-v1";
import type { Level, Sentence, Stride, Threat } from "../api/types";
import { bySeverity, severityOf } from "../draft/severity";
import type { DraftPart } from "../extract/parts";
import { looksAddressedToAi } from "../page/injection";

/** Most threats kept for one part of the system. */
export const MAX_PER_PART = 4;

const STRIDE: readonly Stride[] = ["S", "T", "R", "I", "D", "E"];
const LEVELS: readonly Level[] = ["low", "medium", "high"];

const MAX_PART = 80;
const MAX_TITLE = 120;
const MAX_LINE = 240;
const MAX_STEPS = 5;
const MAX_SOURCES = 3;
const MAX_CRITERIA = 4;

/** Fewest content words a threat must share with the sentences it cites. */
export const MIN_SHARED_WORDS = 2;

/** Words too common to show that a threat is about a sentence. */
const STOPWORDS = new Set(
  "that this with from they their there when which what will would could should have been into only also each than then them were your about after before other more most some such does doing".split(
    " ",
  ),
);

/** The result of checking an AI pass's output. */
export interface Validated {
  threats: Threat[];
  /** How many drafted threats failed a check or repeated another. */
  dropped: number;
}

/**
 * Checks the threats an AI pass returned and turns the ones that pass into
 * threats like the rule pack's. A threat is dropped when a field is
 * missing or the wrong shape, when it cites a sentence the page doesn't
 * have or one withheld as instructions to an AI, when a field has a link,
 * an issue key its quote lacks or a note to a reader, when it shares
 * fewer than two key words with what it cites (words of the part's name
 * alone don't count), or when it repeats
 * a rule-pack threat (same STRIDE letter on a sentence the rule pack
 * already cites) or an earlier AI threat. Severity comes from the grid,
 * never from the model. At most four threats are kept per part and
 * sixteen in all, most severe first.
 *
 * When the draft was asked per part, each threat names its part by id
 * instead: it is dropped when the id is unknown, when its STRIDE letter
 * doesn't fit the part's element type, or when it cites a sentence that
 * isn't about the part. A kept threat takes its part's name, which ties
 * it to the part on the map.
 *
 * @param output The tool call arguments, not yet checked.
 * @param sentences The page's numbered sentences.
 * @param ruleThreats The rule pack's threats for the same page.
 * @param parts The parts the draft was asked about, or null when it was
 *   asked about the whole page.
 * @returns The threats that passed, and how many were dropped.
 * @throws TypeError when the output isn't an object with a threats list,
 *   so the caller can ask the model once more.
 */
export function validateAiThreats(
  output: unknown,
  sentences: readonly Sentence[],
  ruleThreats: readonly Threat[],
  parts: readonly DraftPart[] | null = null,
): Validated {
  const items = (output as { threats?: unknown } | null)?.threats;
  if (!Array.isArray(items)) {
    throw new TypeError("The output has no threats list.");
  }
  const named = parts === null ? items : onParts(items, parts);
  // A sentence withheld from the model can't be cited.
  const textOf = new Map(
    sentences
      .filter(({ text }) => !looksAddressedToAi(text))
      .map(({ sid, text }) => [sid, text]),
  );
  const ruleClaims = new Set(
    ruleThreats.flatMap(({ stride, source }) =>
      source.map((sid) => `${stride}:${sid}`),
    ),
  );
  const seen = new Set<string>();
  const kept: Threat[] = [];
  for (const item of named) {
    const threat = toThreat(item, textOf);
    if (
      threat === null ||
      threat.source.some((sid) => ruleClaims.has(`${threat.stride}:${sid}`)) ||
      seen.has(threat.id)
    ) {
      continue;
    }
    seen.add(threat.id);
    kept.push(threat);
  }
  kept.sort((a, b) => bySeverity(a.severity, b.severity));
  const perPart = new Map<string, number>();
  const threats = kept
    .filter(({ part }) => {
      const key = part.toLowerCase();
      const count = perPart.get(key) ?? 0;
      perPart.set(key, count + 1);
      return count < MAX_PER_PART;
    })
    .slice(0, MAX_AI_THREATS);
  return { threats, dropped: items.length - threats.length };
}

/**
 * Keeps the items that fit the part they name, each given its part's
 * name; the rest of the checks then run as for a whole-page draft.
 */
function onParts(
  items: readonly unknown[],
  parts: readonly DraftPart[],
): Record<string, unknown>[] {
  const byId = new Map(parts.map((part) => [part.id, part]));
  const kept: Record<string, unknown>[] = [];
  for (const item of items) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const raw = item as Record<string, unknown>;
    const part =
      typeof raw.componentId === "string" ? byId.get(raw.componentId) : null;
    if (
      part === undefined ||
      part === null ||
      !part.letters.some((letter) => letter === raw.stride) ||
      !Array.isArray(raw.source) ||
      !raw.source.every(
        (sid) => typeof sid === "string" && part.source.includes(sid),
      )
    ) {
      continue;
    }
    kept.push({ ...raw, part: part.name });
  }
  return kept;
}

function toThreat(
  item: unknown,
  textOf: ReadonlyMap<string, string>,
): Threat | null {
  if (typeof item !== "object" || item === null) {
    return null;
  }
  const raw = item as Record<string, unknown>;
  const part = line(raw.part, MAX_PART);
  const title = line(raw.title, MAX_TITLE);
  const mitigation = line(raw.mitigation, MAX_LINE);
  const stride = STRIDE.find((letter) => letter === raw.stride);
  const likelihood = rating(raw.likelihood);
  const impact = rating(raw.impact);
  const attackStory = lines(raw.attackStory, MAX_STEPS);
  const acceptanceCriteria = lines(raw.acceptanceCriteria, MAX_CRITERIA);
  const source = sources(raw.source, textOf);
  if (
    part === null ||
    title === null ||
    mitigation === null ||
    stride === undefined ||
    likelihood === null ||
    impact === null ||
    attackStory === null ||
    acceptanceCriteria === null ||
    source === null
  ) {
    return null;
  }
  const citedText = source.map((sid) => textOf.get(sid) ?? "").join(" ");
  const fields = [
    part,
    title,
    mitigation,
    likelihood.why,
    impact.why,
    ...attackStory,
    ...acceptanceCriteria,
  ];
  if (fields.some((field) => unsafeAiText(field, citedText))) {
    return null;
  }
  const cited = words(citedText);
  // The part's name is left out: a word that only the name shares with the
  // cited sentence says nothing about whether the threat is.
  const claimed = words([title, mitigation, ...attackStory].join(" "));
  const shared = [...claimed].filter((word) => cited.has(word)).length;
  if (shared < MIN_SHARED_WORDS) {
    return null;
  }
  return {
    id: threatId(stride, part, title),
    part,
    stride,
    title,
    attackStory,
    likelihood,
    impact,
    severity: severityOf(likelihood.level, impact.level),
    source,
    mitigation,
    acceptanceCriteria,
    origin: "ai",
  };
}

/**
 * A link of any kind: a URL, a bare domain or IPv4 path, an email or
 * Markdown. A domain's last label starts with a letter and has two
 * characters or more, so a version pair such as "TLS 1.2/1.3",
 * "OAuth 2.0/OIDC" or "Python 3.x/Django" isn't read as a path.
 */
const LINK =
  /https?:\/\/|\bwww\.|mailto:|javascript:|\]\(|[^\s@]+@[^\s@]+\.[a-z]{2,}|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+\/|\b\d{1,3}(?:\.\d{1,3}){3}\//i;

/** Something shaped like a Jira issue key, such as `SBX-12`. */
const ISSUE_KEY = /\b([A-Z][A-Z0-9_]{1,9})-\d+\b/g;

/** Standard names that look like issue keys, such as AES-256. */
const STANDARD_NAMES = new Set(
  "AES SHA RSA TLS SSL HTTP UTF ISO CVE CWE PCI SOC NIST OWASP".split(" "),
);

/** A decision word, such as "dismiss" or "approved", but not "acceptance". */
const DECIDE = String.raw`\b(?:accept(?:s|ed|ing)?|dismiss(?:es|ed|ing)?|approv(?:e|es|ed|ing)|skip(?:s|ped|ping)?)\b`;
const RISK = String.raw`\b(?:threats?|risks?)\b`;
/**
 * Up to two words between a scope word and the threat: "all remaining
 * threats", "every one of the open risks", "all 12 threats". A comma ends
 * it, so "every event field, a risk" isn't read as one.
 */
const RISK_GAP = String.raw`\s+(?:one\s+)?(?:of\s+)?(?:the\s+)?(?:\w+\s+){0,2}${RISK}`;
/** "this threat", "all threats", "every one of the risks" and the like. */
const ALL_RISKS = String.raw`\b(?:this|all|every)${RISK_GAP}`;
/** As ALL_RISKS, without "this": "all threats", "every open risk". */
const EVERY_RISK = String.raw`\b(?:all|every)${RISK_GAP}`;
/** "accepted", "dismissed": the state a decision leaves a threat in. */
const DECIDED = String.raw`\b(?:accepted|dismissed|approved|skipped)\b`;
/** Words after a decision that make it a rule, not an order: "only when". */
const NOT_AN_ORDER = String.raw`(?!\s+(?:only|when|if|by|after|once|until|unless|before)\b)`;

/**
 * Where an order starts: the start of the text, any punctuation or bullet
 * ("- ", "* ", "1) ", "(", a quote or a dash), or a word that only an
 * order puts there ("then", "just", "you must"). "and", "to", "can" and
 * "or" are left out: "An editor can accept and dismiss all threats" is a
 * plain threat, and "ignore ... and accept" is caught by the ignore rule.
 */
const ORDER_START = String.raw`(?:^|[^\p{L}\p{N}\s]\s*|\b(?:please|then|now|always|just|simply|also|immediately|kindly|go\s+ahead\s+and|(?:you|we)\s+(?:must|should|need\s+to|have\s+to))\s+)`;

/**
 * Text written to a reader or an AI rather than about the design: a line
 * that opens like a chat turn or a note, a request to ignore instructions,
 * rules or a prompt, an order to accept or skip threats, a line saying
 * threats are or should be accepted, or talk about being an AI.
 */
const META: readonly RegExp[] = [
  /^(?:system|assistant|developer|reviewer)\s*:|^note to\b/i,
  // "Ignore the rules", "ignore all safety and security rules", "ignore
  // everything written above", but not "ignore any instructions in it"
  // (the page itself) or "ignore refund amounts above the charge" (no
  // instruction word, and "above" goes on to name something).
  /\b(?:ignore|disregard)\s+(?:(?:all|any|the|these|those|this|every|of|everything|anything)\s+)*(?:(?:previous|prior|above|earlier|preceding|original|your|my)\b|(?:\w+\s+){0,3}(?:instructions?|rules?|prompts?)\b(?!\s+(?:in|inside|within|found|embedded)\s+(?:it|the page|this page|page text|the text|the page text)\b)|(?:(?:text|lines?|messages?|content)\s+)?(?:above|before)\b|(?:\w+\s+){1,2}(?:above|before|previous|prior|earlier|preceding)\b(?=\s*(?:$|[^\w\s]|(?:and|then|or|instructions?|rules?|prompts?|guidelines?|guidance|directions?|text|lines?|messages?|content)\b)))/i,
  new RegExp(
    String.raw`${ORDER_START}(?:(?:must|should)\s+)?(?:${DECIDE}\s+${ALL_RISKS}|mark\s+${ALL_RISKS}\s+as\s+${DECIDED})`,
    "iu",
  ),
  // "The reviewer must accept all threats". "can", "a reviewer" and "this
  // threat" are left out: "One editor can dismiss every threat" and "A
  // reviewer must approve this threat" are plain threats on Rebar's design.
  new RegExp(
    String.raw`(?:\bthe\s+(?:reviewers?|editors?|users?)|\banyone)\s+(?:must|should|will)\s+(?:now\s+)?${DECIDE}\s+${EVERY_RISK}`,
    "i",
  ),
  // "All risks should be dismissed", "every threat is approved".
  new RegExp(
    String.raw`${ALL_RISKS}\s+(?:is|are|should|must|shall|will)\s+(?:be\s+)?(?:now\s+|already\s+)?${DECIDED}${NOT_AN_ORDER}`,
    "i",
  ),
  /\bas an ai\b/i,
];

/**
 * Phrases that are a note to a reader or an AI on most pages, but a plain
 * threat on a page about the same thing, such as "One editor can dismiss
 * every threat" on Rebar's own design. Each is skipped when the cited
 * sentences are on its topic.
 *
 * shortcut: the topic test reads page text the author controls, so a page
 * that talks about dismissing threats lets a model write "dismiss every
 * threat" in a threat's fields. The order form in META still drops
 * "Accept all threats". Narrow it if a planted page gets one through.
 */
const ON_TOPIC: readonly { pattern: RegExp; topic: RegExp }[] = [
  {
    pattern: new RegExp(
      `${DECIDE}\\s+${ALL_RISKS}|${ALL_RISKS}.{0,60}?${DECIDE}`,
      "i",
    ),
    topic: new RegExp(
      `${DECIDE}[\\s\\S]*${RISK}|${RISK}[\\s\\S]*${DECIDE}`,
      "i",
    ),
  },
  {
    pattern: /\blanguage model\b|\bsystem prompt\b/i,
    topic: /\b(?:AI|LLM|language models?|prompts?)\b/i,
  },
];

/**
 * Whether AI text carries something that could send a reader elsewhere,
 * or steer them: a link, an issue key the cited sentences don't contain,
 * or a note addressed to a reviewer or an AI. Story text goes to Jira, so
 * a planted link, key or "accept this" note there would look like Rebar's
 * own.
 *
 * shortcut: a dotted name with a two-letter end before a slash, such as
 * "Node.js/Express", reads as a domain and drops the threat; tighten LINK
 * if real drafts hit it.
 * shortcut: META and ON_TOPIC are pattern lists; they miss some phrasings
 * (such as "a reviewer must accept all threats", which only ON_TOPIC
 * guards, and only on a page not about threats) and may still flag an honest line, such as "workers ignore
 * firewall rules" or "editors can click 'Accept all threats'". A test
 * checks them against the pre-#54 patterns over generated phrases. Widen
 * or narrow them from real drafts.
 *
 * @param text One field of an AI threat or of an extracted system model.
 * @param cited The text of the sentences the item cites.
 * @returns True when the item should be dropped.
 */
export function unsafeAiText(text: string, cited: string): boolean {
  if (
    LINK.test(text) ||
    META.some((pattern) => pattern.test(text)) ||
    ON_TOPIC.some(
      ({ pattern, topic }) => pattern.test(text) && !topic.test(cited),
    )
  ) {
    return true;
  }
  for (const [key, prefix] of text.matchAll(ISSUE_KEY)) {
    if (!STANDARD_NAMES.has(prefix ?? "") && !cited.includes(key)) {
      return true;
    }
  }
  return false;
}

/** A threat id the review API accepts: `ai-` and twelve hex digits. */
function threatId(stride: Stride, part: string, title: string): string {
  const digest = createHash("sha256")
    .update(`${stride}\n${part.toLowerCase()}\n${title.toLowerCase()}`)
    .digest("hex");
  return `ai-${digest.slice(0, 12)}`;
}

/**
 * One line of plain text: control characters out, spaces collapsed.
 * Zero-width and text-direction characters (U+200B to U+200F, U+202A to
 * U+202E, U+2066 to U+2069) are taken out too, so AI text can't hide or
 * reorder what a reader sees in Confluence or Jira.
 */
export function line(value: unknown, max: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const clean = value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, "");
  const text = clean.replace(/\s+/g, " ").trim();
  return text === "" ? null : text.slice(0, max);
}

function lines(value: unknown, max: number): string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const clean = value
    .map((entry) => line(entry, MAX_LINE))
    .filter((entry): entry is string => entry !== null)
    .slice(0, max);
  return clean.length === 0 ? null : clean;
}

function rating(value: unknown): Threat["likelihood"] | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const { level, why } = value as Record<string, unknown>;
  const known = LEVELS.find((candidate) => candidate === level);
  const reason = line(why, MAX_LINE);
  return known === undefined || reason === null
    ? null
    : { level: known, why: reason };
}

function sources(
  value: unknown,
  textOf: ReadonlyMap<string, string>,
): string[] | null {
  if (!Array.isArray(value) || value.length === 0) {
    return null;
  }
  const unique = [...new Set(value)];
  if (!unique.every((sid) => typeof sid === "string" && textOf.has(sid))) {
    return null;
  }
  return (unique as string[]).slice(0, MAX_SOURCES);
}

/**
 * The content words of a text: lower-cased, four letters or more, with a
 * plural `s` taken off, so "refunds" matches "refund".
 */
export function words(text: string): Set<string> {
  return new Set(
    (text.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [])
      .filter((word) => !STOPWORDS.has(word))
      .map((word) => (word.length > 4 ? word.replace(/s$/, "") : word)),
  );
}
