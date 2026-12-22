// The Event pipeline sample (docs/evidence/sample-event-pipeline.*) as a
// reviewed draft with a map, for the screenshot harness and the band's
// fit test. Where each piece comes from:
// - Rule pack threats: applyRules over the sample's own sentences, run
//   here, so they are the offline first draft exactly.
// - AI threats: the six "Expected AI risks" in the answer key
//   (docs/evidence/key-event-pipeline.md, section B), with its STRIDE
//   letter, severity and cited sentence.
// - Two "fair extras" the key names (s20, s47), titled here.
// - Two made up (s13, s30), listed by id in EP_MADE_UP, so the page has
//   12 threats. ReviewedThreat has no field for it, so they carry no flag.
// - The map: made up from the page's flow line (s11) and text. No AI
//   extraction ran.
//
// shortcut: no live run is stored for this sample, so this is the key's
// view of it, not what a live AI pass drafted. Replace it with a stored
// live run if one is kept.
import eventPipeline from "../../docs/evidence/sample-event-pipeline.adf.json";
import type { ReviewedThreat, Severity, Stride } from "../../src/api/types";
import type { SavedSystemModel } from "../../src/extract/model";
import { applyRules } from "../../src/draft/rule-pack";
import { adfToBlocks } from "../../src/page/adf-text";
import { toSentences } from "../../src/page/sentences";

/** The sample page as Rebar reads it. */
export const EP_ADF = eventPipeline;
export const EP_SENTENCES = toSentences(adfToBlocks(eventPipeline));
const text = new Map(EP_SENTENCES.map(({ sid, text: t }) => [sid, t]));

type Part = SavedSystemModel["model"]["components"][number];
type Link = SavedSystemModel["model"]["flows"][number];

const part = (
  id: string,
  name: string,
  kind: Part["kind"],
  boundary: string | null,
): Part => ({ id, name, kind, boundary, source: ["s11"] });

const link = (
  id: string,
  from: string,
  to: string,
  data: string,
  crossesBoundary: boolean,
): Link => ({ id, from, to, data, crossesBoundary, source: ["s11"] });

/** The pipeline's parts and flows, from s11 and the page text. */
export const EP_MODEL: SavedSystemModel = {
  status: "ready",
  textHash: "e".repeat(64),
  message: null,
  model: {
    boundaries: [
      { id: "b1", name: "Internet", source: ["s12"] },
      { id: "b2", name: "Event pipeline", source: ["s9"] },
      { id: "b3", name: "Warehouse", source: ["s28"] },
    ],
    components: [
      part("c1", "Browser", "external", "b1"),
      part("c2", "Partners", "external", "b1"),
      part("c3", "Collector", "process", "b2"),
      part("c4", "Partner webhook", "process", "b2"),
      part("c5", "Raw-events topic", "store", "b2"),
      part("c6", "Enricher", "process", "b2"),
      part("c7", "Clean-events topic", "store", "b2"),
      part("c8", "Dead-letter", "store", "b2"),
      part("c9", "Loader", "process", "b2"),
      part("c10", "Warehouse", "store", "b3"),
      part("c11", "BI tool", "process", "b3"),
      part("c12", "Analysts", "external", null),
      part("c13", "On-call laptop", "external", null),
    ],
    flows: [
      link("f1", "c1", "c3", "Browser events", true),
      link("f2", "c2", "c4", "Partner events with partner_id", true),
      link("f3", "c3", "c5", "Raw event", false),
      link("f4", "c4", "c5", "Raw event", false),
      link("f5", "c5", "c6", "Raw event", false),
      link("f6", "c6", "c7", "Event with geo and device", false),
      link("f7", "c6", "c8", "Event that failed to parse", false),
      link("f8", "c7", "c9", "Batch of 5,000 events", false),
      link("f9", "c9", "c10", "SQL insert", true),
      link("f10", "c10", "c11", "Events table rows", false),
      link("f11", "c11", "c12", "Funnel dashboards", true),
      link("f12", "c13", "c5", "Replay with broker password", true),
    ],
    assumptions: [],
  },
};

/**
 * EP_MODEL with one made-up flow back from Enricher to Raw-events topic
 * ("Offset commit"), so Enricher both feeds and reads Raw-events topic.
 * The sample has no such two-way pair; this is for the flow strip's
 * two-way test and screenshots only.
 */
export const EP_MODEL_TWO_WAY: SavedSystemModel =
  EP_MODEL.status === "ready"
    ? {
        ...EP_MODEL,
        model: {
          ...EP_MODEL.model,
          flows: [
            ...EP_MODEL.model.flows,
            link("f13", "c6", "c5", "Offset commit", false),
          ],
        },
      }
    : EP_MODEL;

/** A made-up 120-character flow label, as a long AI-drafted one can be. */
export const LONG_LABEL =
  "Raw event with user id, session id, device fingerprint, IP address, geo hint, partner id, and all of the request headers";

/**
 * EP_MODEL with Clean-events topic to Loader (f8) carrying LONG_LABEL in
 * place of "Batch of 5,000 events". For the long-label wrap test and
 * screenshots only.
 */
export const EP_MODEL_LONG_LABEL: SavedSystemModel =
  EP_MODEL.status === "ready"
    ? {
        ...EP_MODEL,
        model: {
          ...EP_MODEL.model,
          flows: EP_MODEL.model.flows.map((flow) =>
            flow.id === "f8" ? { ...flow, data: LONG_LABEL } : flow,
          ),
        },
      }
    : EP_MODEL;

const draft: ReviewedThreat["review"] = {
  status: "draft",
  dismissReason: null,
  reviewedBy: null,
  reviewedAt: null,
};

/** The rule pack's part names, as parts of this map. */
const TIED: Record<string, string> = {
  "Inbound callback": "Partner webhook",
  "Data store": "Raw-events topic",
};

const rules: ReviewedThreat[] = applyRules(EP_SENTENCES).map((threat) => ({
  ...threat,
  part: TIED[threat.part] ?? threat.part,
  quotes: threat.source.map((sid) => text.get(sid) ?? ""),
  review: draft,
  current: true,
  story: null,
  bodyHash: "0".repeat(64),
}));

const keyed = (
  id: string,
  severity: Severity,
  stride: Stride,
  on: string,
  title: string,
  sid: string,
): ReviewedThreat => ({
  id,
  part: on,
  stride,
  title,
  attackStory: [
    "Someone finds the weak spot in the pipeline.",
    "They use it to change or read events they shouldn't.",
  ],
  likelihood: { level: "medium", why: "The page says it happens today." },
  impact: { level: "high", why: "Billing and funnel numbers go wrong." },
  severity,
  source: [sid],
  mitigation: "Fix it in the service and log every failure.",
  acceptanceCriteria: ["The weak spot is closed and a test proves it."],
  origin: "ai",
  quotes: [text.get(sid) ?? ""],
  review: draft,
  current: true,
  story: null,
  bodyHash: "1".repeat(64),
});

/** Threats the key does not name, made up to reach 12 on the page. */
export const EP_MADE_UP = new Set(["ep-collector-shape", "ep-bi-access"]);

/**
 * Every threat on the page, in page order, so threat N is the Nth here:
 * 4 is the backpressure gap (s20), 7 the rule pack's card numbers at
 * rest (s27), 11 the replay double count (s34).
 */
export const EP_THREATS: ReviewedThreat[] = [
  keyed(
    "ep-collector-shape",
    "Low",
    "T",
    "Collector",
    "Collector accepts any event that is valid JSON",
    "s13",
  ),
  ...rules.filter(({ source }) => source[0] === "s14"),
  keyed(
    "ep-silent-drop",
    "Medium",
    "R",
    "Enricher",
    "Events that fail to parse vanish with no record",
    "s17",
  ),
  keyed(
    "ep-backpressure",
    "Medium",
    "D",
    "Collector",
    "Collector has no plan when the broker is slow",
    "s20",
  ),
  keyed(
    "ep-sql",
    "Critical",
    "T",
    "Loader",
    "Loader builds SQL from event fields",
    "s21",
  ),
  keyed(
    "ep-dead-letter",
    "Medium",
    "I",
    "Dead-letter",
    "Dead-letter keeps failed payloads forever with no owner",
    "s25",
  ),
  ...rules.filter(({ source }) => source[0] === "s27"),
  keyed(
    "ep-broker-user",
    "High",
    "E",
    "Raw-events topic",
    "One broker user reads and writes every topic",
    "s29",
  ),
  keyed(
    "ep-bi-access",
    "Low",
    "R",
    "BI tool",
    "Analyst reads through the BI tool are not logged",
    "s30",
  ),
  keyed(
    "ep-wiki-password",
    "High",
    "I",
    "On-call laptop",
    "Production broker password sits in the team wiki",
    "s33",
  ),
  keyed(
    "ep-replay",
    "Medium",
    "T",
    "Loader",
    "Replays double count orders in the billing rollup",
    "s34",
  ),
  keyed(
    "ep-onboarding",
    "Medium",
    "S",
    "Partner webhook",
    "No partner onboarding, so nobody checks who a partner is",
    "s47",
  ),
];
