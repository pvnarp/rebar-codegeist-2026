/** What a part of the system is, as STRIDE per element sees it. */
export type ComponentKind = "external" | "process" | "store";

/** A trust zone the page describes. */
export interface Boundary {
  /** `b1`, `b2`, ... in the order the model lists them. */
  id: string;
  name: string;
  /** Ids of the page sentences that state it. */
  source: string[];
}

/** A part of the system: an outside party, a process or a data store. */
export interface Component {
  /** `c1`, `c2`, ... in the order the model lists them. */
  id: string;
  name: string;
  kind: ComponentKind;
  /** The boundary it sits in, or null when the page doesn't say. */
  boundary: string | null;
  source: string[];
}

/** Data moving from one component to another. */
export interface Flow {
  /** `f1`, `f2`, ... in the order the model lists them. */
  id: string;
  from: string;
  to: string;
  data: string;
  /** True when its ends sit in different boundaries; Rebar computes it. */
  crossesBoundary: boolean;
  source: string[];
}

/** Something the design relies on that the page doesn't state. */
export interface Assumption {
  text: string;
  source: string[];
}

/** The system a design page describes. */
export interface SystemModel {
  components: Component[];
  flows: Flow[];
  boundaries: Boundary[];
  assumptions: Assumption[];
}

/** How the latest extraction for a page went. */
export type ExtractStatus = "ready" | "too_many" | "failed";

/** The saved system model of a page, with how it was made. */
export interface SavedSystemModel {
  status: ExtractStatus;
  /** The hash of the page text the model was made from. */
  textHash: string;
  /** A note for the reader when status isn't ready. */
  message: string | null;
  model: SystemModel;
  /**
   * The version of the AI pass that drew it, which names a section when
   * it was drawn for one. Set only when loadSystemModel is asked for it.
   */
  jobVersion?: string;
}
