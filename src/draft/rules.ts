import type { Rating, Stride } from "../api/types";

/**
 * A known design pattern that brings a known threat. A rule fires when a
 * sentence matches every pattern in `when`, unless the sentence matches
 * `unlessSentence` or another sentence on the page states the control in
 * `control` without negating it. `unlessSentence` is judged per "but" or
 * ";" clause, and the first `when` pattern names the rule's subject: a
 * clause without it is a modifier ("but only in tokenized form").
 * With `partFrom`, the threat's part is the name its first group catches
 * in the first cited sentence, so the map only shows parts the page names.
 */
export interface Rule {
  id: string;
  part: string;
  partFrom?: RegExp;
  stride: Stride;
  when: readonly RegExp[];
  control?: RegExp;
  unlessSentence?: RegExp;
  title: string;
  attackStory: readonly string[];
  likelihood: Rating;
  impact: Rating;
  mitigation: string;
  acceptanceCriteria: readonly string[];
}

/** Storing or logging, but not "log in", "log into" and the like. */
const STORAGE_VERB =
  /\b(stor(e|es|ed|ing)|keeps?|keeping|kept|sav(e|es|ed|ing)|records?|recorded|recording)\b|\blog(s|ged|ging)?\b(?!\s+(in|into|on|onto|out)\b)/i;

/** States that people can't approve their own requests. */
const SELF_APPROVAL_BLOCKED =
  /\b(four[- ]eyes|separation of duties|different (person|approver)|second (person|approver)|(cannot|can't|can not|can never) approve (their|his|her) own|(no one|nobody) can approve (their|his|her) own)\b/i;

/** Data that must never be stored in full. */
const SENSITIVE_DATA =
  /\b(full card|card numbers?|card details|cvv|cvc|security codes?|social security|passport numbers?|passwords?)\b/i;

/** Values that unlock another system. */
const SECRET =
  /\b(api keys?|secret keys?|client secrets?|access keys?|private keys?|signing keys?|credentials|passwords?|(access|bearer|auth|refresh) tokens?|connection strings?|secrets)\b/i;

/** Places a secret should never sit in plain form. */
const SECRET_PLACE =
  /\b(config\w*|settings files?|\.env|env files?|source (code|control)|repo(sitory|sitories)?|checked in|committed|hard[- ]?coded)\b|\blog(s|ged|ging)?\b(?!\s+(in|into|on|onto|out)\b)/i;

/** An address the user, not the system, picks. */
const USER_URL =
  /\b(users?|customers?|callers?|tenants?|clients?)[- ]?(supplied|provided|given|entered|submitted|chosen)\s+(urls?|links?|addresses)\b|\b(any|a custom|their own|its own)\s+(urls?|links?|web addresses)\b|\b(enters?|pastes?|provides?|supplies?|gives?|submits?|types?)\s+(an?|the|their|its)?\s*(image |feed |profile |website )?(urls?|links?|web address)\b/i;

/** Admin-level accounts. */
const ADMIN_ACCOUNT =
  /\b(admin\w*|root|superusers?|super users?|ops|operators?)\b/i;

/**
 * A screen or console people act from, with the word before it as the
 * page says it: "admin screen", "Users screen", "admin console".
 */
const ADMIN_SURFACE =
  /\b((?:(?!(?:the|a|an|one|its|their|our|this|that|any)\b)[\w-]+\s+)?(?:screens?|consoles?|panels?|portals?|dashboards?|back[- ]?office|backoffice|support tools?|admin (?:ui|pages?|tools?|app)))\b/i;

/** One login used by more than one person. */
const SHARED_LOGIN =
  /\b(shared?|shares|sharing|generic|common|the same|a single|one)\s+(\w+\s+){0,2}(accounts?|logins?|credentials|passwords?)\b|\b(accounts?|logins?|credentials|passwords?)\s+(\w+\s+){0,3}(shared|in common)\b/i;

export const RULES: readonly Rule[] = [
  {
    id: "inbound-callback-spoofing",
    part: "Inbound callback",
    stride: "S",
    when: [/\b(callbacks?|webhooks?)\b/i],
    control:
      /\b(signatures?|signed (requests?|calls?|callbacks?|payloads?|webhooks?)|hmac|mutual tls|mtls|shared secret)\b|\bunsigned\b/i,
    title: "Inbound callback can be spoofed",
    attackStory: [
      "Find the callback URL",
      "Send a request that looks like the partner's",
      "The system acts on a status the partner never sent",
    ],
    likelihood: {
      level: "medium",
      why: "Anyone who learns the URL can call it",
    },
    impact: {
      level: "high",
      why: "A faked call changes state the system trusts",
    },
    mitigation:
      "Verify a signature on every callback and reject unsigned or replayed calls",
    acceptanceCriteria: [
      "A callback with a missing or wrong signature is rejected with 401",
      "A callback replayed after five minutes is rejected",
    ],
  },
  {
    id: "public-endpoint-rate-limit",
    part: "Public endpoint",
    stride: "D",
    when: [/\bpublic\b/i, /\b(endpoints?|apis?|urls?|routes?)\b/i],
    control: /\b(rate[- ]?limit\w*|throttl\w*|quotas?)\b/i,
    title: "Public endpoint has no rate limit",
    attackStory: [
      "Script thousands of requests a minute",
      "The endpoint and what sits behind it slow down",
      "Real users get errors",
    ],
    likelihood: {
      level: "high",
      why: "Open to the internet and needs no special access",
    },
    impact: { level: "medium", why: "Slows or stops the service for everyone" },
    mitigation: "Rate limit each caller and each account, and alert on spikes",
    acceptanceCriteria: [
      "Requests over the limit get 429 with a Retry-After header",
      "Limits apply per account and per source address",
    ],
  },
  {
    id: "client-amount-tampering",
    part: "Client request",
    stride: "T",
    when: [
      /\b(calls?|sends?|requests?|posts?|puts?|submits?|picks?|enters?)\b[^.?!]{0,80}\b(amounts?|prices?|totals?|quantit(y|ies))\b|\b(amounts?|prices?|totals?|quantit(y|ies))\b[^.?!]{0,80}\b(comes? from|(sent|submitted|posted|entered|passed|supplied|provided) (by|from|in))\b/i,
    ],
    control:
      /\b(check|verif|validat|compar)\w*\b[^.?!]{0,80}\b(amount|charge|price|total)s?\b|\b(amount|charge|price|total)s?\b[^.?!]{0,40}\b(checked|verified|validated|compared)\b/i,
    title: "Amount sent by the client is trusted",
    attackStory: [
      "Make a small real purchase",
      "Send a request with a much larger amount",
      "The system moves money without checking the original",
    ],
    likelihood: { level: "medium", why: "Needs a valid request, nothing more" },
    impact: { level: "high", why: "Direct money loss" },
    mitigation:
      "Check every amount on the server against the original record and earlier changes",
    acceptanceCriteria: [
      "A request for more than the original amount is rejected with 422",
      "Partial amounts never add up to more than the original",
    ],
  },
  {
    id: "admin-action-audit",
    part: "Admin screen",
    partFrom: ADMIN_SURFACE,
    stride: "R",
    // The sentence must name the screen or console the action is taken
    // from: "administrators should ensure ... creation" (KEP-277) is not
    // an admin action and must not put an "Admin screen" on the map.
    when: [
      /\b(admin(s|istrators?)?|support tool|back office|backoffice)\b/i,
      /\b(issu|approv|delet|chang|edit|updat|refund|creat|grant)\w*\b/i,
      ADMIN_SURFACE,
    ],
    control: /\b(audit\w*|activity log|change log|history of changes)\b/i,
    title: "Admin actions leave no audit record",
    attackStory: [
      "An insider takes a sensitive action from the admin screen",
      "Nothing records who did it",
      "A later dispute cannot be settled",
    ],
    likelihood: {
      level: "medium",
      why: "Insiders act, and disputes come later",
    },
    impact: { level: "medium", why: "No way to prove who did what" },
    mitigation:
      "Write an append-only audit record for every admin action, with actor and time",
    acceptanceCriteria: [
      "Every admin action writes an audit record with actor, action and time",
      "Audit records cannot be edited or deleted from the admin screen",
    ],
  },
  {
    id: "self-approval",
    part: "Approval step",
    stride: "E",
    when: [
      /\bapprov\w*\b/i,
      /\b(any \w+(?: \w+)? can approve|approv\w* (?:their|his|her) own|approv\w* (?:it|them) themselves|including (?:one|ones|those) (?:they|he|she) (?:created|made|raised|requested))\b/i,
    ],
    control: SELF_APPROVAL_BLOCKED,
    unlessSentence: SELF_APPROVAL_BLOCKED,
    title: "People can approve their own requests",
    attackStory: [
      "Create a request that needs approval",
      "Approve it with the same account",
      "The approval step adds no protection",
    ],
    likelihood: { level: "medium", why: "Any approver can do it alone" },
    impact: {
      level: "high",
      why: "Defeats the control the approval exists for",
    },
    mitigation: "Require a different person to approve than the one who asked",
    acceptanceCriteria: [
      "Approving your own request is rejected with 403",
      "The approval record names both the requester and the approver",
    ],
  },
  {
    id: "sensitive-data-at-rest",
    part: "Data store",
    stride: "I",
    when: [SENSITIVE_DATA, STORAGE_VERB],
    unlessSentence: new RegExp(
      `\\b(mask\\w*|tokeni[sz]\\w*|last four|encrypt\\w*|hash\\w*)\\b|(\\b(not|never|without)|n't)\\s+(\\w+\\s+){0,4}(${STORAGE_VERB.source})|\\bno\\s+(\\w+\\s+){0,2}(${SENSITIVE_DATA.source})`,
      "i",
    ),
    title: "Stored records expose sensitive data in full",
    attackStory: [
      "Get read access to the records, through a bug or an insider",
      "Read the sensitive values in full",
      "Use or sell them",
    ],
    likelihood: {
      level: "medium",
      why: "Anyone who can read the records sees the data",
    },
    impact: { level: "high", why: "A breach of payment or identity data" },
    mitigation:
      "Store only what is needed, masked or tokenized, and never full card data",
    acceptanceCriteria: [
      "Records hold at most the last four digits of a card",
      "No full card number appears in the database, logs or API responses",
    ],
  },
  {
    id: "secrets-in-config-or-logs",
    part: "Config and logs",
    stride: "I",
    when: [SECRET, SECRET_PLACE],
    control:
      /\b(secrets? managers?|vaults?|key vaults?|kms|key management|secret stores?|forge secrets?|encrypted (environment )?variables?|redact\w*|scrub\w*)\b/i,
    unlessSentence:
      /\b(redact\w*|mask\w*|scrub\w*|vaults?|secrets? managers?|kms|hash\w*|encrypt\w*)\b|(\b(not|never|no)|n't)\s+(\w+\s+){0,4}(log|logs|logged|store|stores|stored|keep|keeps|kept|write|writes|written|commit|commits|committed|checked in|save|saves|saved|put|puts|in)\b/i,
    title: "Secrets sit in config files or logs",
    attackStory: [
      "Read a config file, a repo or a log",
      "Copy the key or password in plain text",
      "Use it to get into the system it unlocks",
    ],
    likelihood: {
      level: "medium",
      why: "Config, repos and logs are read by many people and tools",
    },
    impact: { level: "high", why: "The key opens another system in full" },
    mitigation:
      "Keep secrets in a secrets store, load them at run time, and redact them from logs",
    acceptanceCriteria: [
      "No key, token or password appears in config files or the repo",
      "Logs show a redacted value where a secret would appear",
    ],
  },
  {
    id: "internal-call-no-auth",
    part: "Internal call",
    stride: "E",
    when: [
      /\binternal(-only)? (apis?|endpoints?|calls?|routes?)\b|\b(apis?|endpoints?|routes?) (is|are) (internal|internal-only)\b/i,
    ],
    control:
      /\b(authenticat\w*|authoriz\w*|service (tokens?|accounts?|identity|credentials)|signed (tokens?|requests?)|jwts?|mtls|mutual tls|iam roles?|zero trust)\b/i,
    title: "Internal calls are trusted without checking the caller",
    attackStory: [
      "Get a foothold on any machine inside the network",
      "Call the internal API directly",
      "It does what any caller asks, with no check of who called",
    ],
    likelihood: {
      level: "medium",
      why: "Needs a foothold inside, which one bug can give",
    },
    impact: {
      level: "high",
      why: "Every internal action is open to the caller",
    },
    mitigation:
      "Check the caller's identity and rights on every internal call, as for public ones",
    acceptanceCriteria: [
      "An internal call without a valid service identity is rejected with 401",
      "A service can call only the actions it is allowed, others get 403",
    ],
  },
  {
    id: "file-upload-unchecked",
    part: "File upload",
    stride: "T",
    when: [
      /\bupload\w*\b/i,
      /\b(files?|images?|documents?|photos?|pictures?|pdfs?|csvs?|videos?|receipts?|avatars?|attachments?)\b/i,
    ],
    control:
      /\b(file types?|content types?|mime|allow[- ]?list\w*|size limits?|max(imum)? (file )?size|virus\w*|malware|antivirus|scann\w*)\b|\b\d+\s?(mb|kb|gb)\b/i,
    title: "Uploaded files are not checked for type or size",
    attackStory: [
      "Upload a huge file, or a script dressed as an image",
      "The system stores it and serves it back",
      "Storage fills up, or the file runs in another user's browser",
    ],
    likelihood: { level: "medium", why: "Anyone who can upload can try it" },
    impact: {
      level: "medium",
      why: "Fills storage or attacks other users who open the file",
    },
    mitigation:
      "Check each upload's type against an allow list and its size against a limit, on the server",
    acceptanceCriteria: [
      "A file of a type not on the allow list is rejected with 415",
      "A file over the size limit is rejected with 413",
    ],
  },
  {
    id: "user-url-fetch",
    part: "Outbound call",
    stride: "I",
    when: [
      USER_URL,
      /\b(fetch\w*|download\w*|calls?|requests?|posts?|sends?|pulls?|loads?|retriev\w*|previews?|crawl\w*|pings?|reads?)\b/i,
    ],
    control:
      /\b(allow[- ]?list\w*|deny[- ]?list\w*|block\w* (private|internal)|private (ip|address\w*|ranges?)|internal (ip|address\w*|ranges?)|ssrf|egress (proxy|filter\w*))\b/i,
    title: "Server fetches any URL a user gives it",
    attackStory: [
      "Give the system an address inside the private network",
      "The server fetches it with its own network access",
      "Internal data or cloud keys come back to the attacker",
    ],
    likelihood: { level: "medium", why: "Needs only a URL field" },
    impact: {
      level: "high",
      why: "Reaches systems that were never meant to be public",
    },
    mitigation:
      "Fetch only allowed hosts over https, and block private and internal addresses",
    acceptanceCriteria: [
      "A URL that points to a private or internal address is rejected",
      "Redirects to a blocked address are not followed",
    ],
  },
  {
    id: "token-no-expiry",
    part: "Session token",
    stride: "S",
    when: [
      /\b(tokens?|sessions?|api keys?|access keys?|cookies?|links?)\b/i,
      /(\b(never|not|no longer)|n't)\s+(\w+\s+)?(expire|time out)\b|\bno (expiry|expiration|expiry date|expiration date|timeout|ttl)\b|\b(valid|lasts?|lives?) forever\b|\bnon[- ]expiring\b|\blong[- ]lived\b/i,
    ],
    control: /\b(expir(es|ed|y) (after|in|at)|ttl of|rotat\w*|revok\w*)\b/i,
    unlessSentence: /\b(rotat\w*|revok\w*)\b/i,
    title: "Tokens never expire",
    attackStory: [
      "Steal one token from a log, a laptop or a link",
      "Use it weeks or months later",
      "It still works, because nothing ends it",
    ],
    likelihood: {
      level: "medium",
      why: "Tokens leak, and an old one still works",
    },
    impact: { level: "high", why: "A stolen token acts as the user for good" },
    mitigation:
      "Give every token a short lifetime, and let people revoke one at any time",
    acceptanceCriteria: [
      "A token past its lifetime is rejected with 401",
      "A revoked token is rejected with 401 within a minute",
    ],
  },
  {
    id: "data-no-retention",
    part: "Data store",
    stride: "I",
    when: [
      /\b(kept|keeps?|stored|stores?|retained|retains?|held|saved|archived)\b[^.?!]{0,60}\b(forever|indefinitely|permanently|for good)\b|\bno (retention|deletion) (limits?|polic(y|ies)|periods?|rules?|dates?)\b|\bnever (deleted|purged|removed|cleaned up)\b/i,
    ],
    control:
      /\b(retention (limits?|polic(y|ies)|periods?|rules?)|(deleted|purged|removed|erased) after|auto[- ]?delet\w*)\b/i,
    title: "Data is kept with no time limit",
    attackStory: [
      "Data builds up for years with no end date",
      "One breach or insider reads all of it",
      "Old records that no one needs leak along with the new",
    ],
    likelihood: {
      level: "low",
      why: "Needs a breach, but every year adds more to lose",
    },
    impact: { level: "high", why: "A breach exposes every record ever kept" },
    mitigation:
      "Set a retention limit for each kind of data and delete it when the limit passes",
    acceptanceCriteria: [
      "Each table or store has a stated retention limit",
      "A scheduled job deletes records older than their limit",
    ],
  },
  {
    id: "shared-admin-account",
    part: "Admin account",
    stride: "R",
    when: [ADMIN_ACCOUNT, SHARED_LOGIN],
    control:
      /\b(named accounts?|individual accounts?|personal accounts?|own (accounts?|logins?)|sso|single sign[- ]on|per[- ]person)\b/i,
    unlessSentence:
      /(\b(no|never|not|nobody|no one)\b|n't)\s+(\w+\s+){0,2}shar\w*/i,
    title: "Admins share one account",
    attackStory: [
      "Several people sign in with the same admin login",
      "One of them takes a harmful action",
      "No record shows which person it was",
    ],
    likelihood: {
      level: "medium",
      why: "A shared password spreads and is rarely changed",
    },
    impact: { level: "medium", why: "No one can be held to an admin action" },
    mitigation:
      "Give each admin a named account with single sign-on, and remove the shared login",
    acceptanceCriteria: [
      "Every admin signs in with their own named account",
      "Audit records name the person behind each admin action",
    ],
  },
  {
    id: "service-traffic-unencrypted",
    part: "Service link",
    stride: "I",
    when: [
      /\b(service[- ]to[- ]service|between (the )?(services|microservices)|(internal|private) (traffic|network|connections?)|(services|microservices) (call|talk to|connect to) each other)\b/i,
    ],
    control:
      /\b(tls|ssl|https|mtls|mutual tls|encrypt\w*|service mesh|wireguard|ipsec)\b/i,
    title: "Traffic between services is not encrypted",
    attackStory: [
      "Get onto the network between two services",
      "Read or change the traffic as it passes",
      "Steal data or tokens, or send false answers",
    ],
    likelihood: {
      level: "low",
      why: "Needs a place on the internal network first",
    },
    impact: { level: "high", why: "Every call between services is exposed" },
    mitigation:
      "Encrypt all traffic between services with TLS, and check each side's certificate",
    acceptanceCriteria: [
      "Every connection between services uses TLS 1.2 or newer",
      "A plain-text connection between services is refused",
    ],
  },
];
