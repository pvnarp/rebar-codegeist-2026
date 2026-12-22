import { useState, type ReactElement, type SyntheticEvent } from "react";
import type {
  AddThreatRequest,
  Level,
  Sentence,
  Stride,
  ThreatText,
} from "../../../src/api/types";

const STRIDE_NAMES: Record<Stride, string> = {
  S: "S: Spoofing",
  T: "T: Tampering",
  R: "R: Repudiation",
  I: "I: Information disclosure",
  D: "D: Denial of service",
  E: "E: Elevation of privilege",
};
const LEVELS: readonly Level[] = ["low", "medium", "high"];

/** The longest a sentence reads in the source picker. */
const SENTENCE_PREVIEW = 90;

interface EditProps {
  /** The threat's text now. */
  text: ThreatText;
  busy: boolean;
  onSave: (text: ThreatText) => void;
  onCancel: () => void;
}

/** Edit a threat's title, attack story, fix and acceptance criteria. */
export function EditThreatForm({
  text,
  busy,
  onSave,
  onCancel,
}: EditProps): ReactElement {
  const [draft, setDraft] = useState(() => toFields(text));
  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    onSave(fromFields(draft));
  };
  return (
    <form className="threat-form" onSubmit={submit}>
      <TextFields fields={draft} busy={busy} onChange={setDraft} />
      <div className="form-buttons">
        <button type="submit" className="primary" disabled={busy}>
          Save as edited
        </button>
        <button type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

interface AddProps {
  sentences: readonly Sentence[];
  /** Part names to suggest, from the map and the other threats. */
  parts: readonly string[];
  busy: boolean;
  onAdd: (request: AddThreatRequest) => void;
  onCancel: () => void;
}

/** Add a threat the draft missed, tied to the page sentence it comes from. */
export function AddThreatForm({
  sentences,
  parts,
  busy,
  onAdd,
  onCancel,
}: AddProps): ReactElement {
  const [text, setText] = useState(() =>
    toFields({
      title: "",
      attackStory: [],
      mitigation: "",
      acceptanceCriteria: [],
    }),
  );
  const [part, setPart] = useState("");
  const [stride, setStride] = useState<Stride>("S");
  const [likelihood, setLikelihood] = useState<Level>("medium");
  const [impact, setImpact] = useState<Level>("medium");
  const [sid, setSid] = useState("");
  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    onAdd({
      part,
      stride,
      likelihood,
      impact,
      source: [sid],
      ...fromFields(text),
    });
  };
  return (
    <form className="threat-form" onSubmit={submit}>
      <h3>Add a threat</h3>
      <label>
        Source sentence
        <select
          required
          value={sid}
          disabled={busy}
          onChange={(event) => {
            setSid(event.target.value);
          }}
        >
          <option value="">Pick the sentence it comes from</option>
          {sentences.map(({ sid: id, text: sentence }) => (
            <option key={id} value={id}>
              {sentence.length > SENTENCE_PREVIEW
                ? `${sentence.slice(0, SENTENCE_PREVIEW)}…`
                : sentence}
            </option>
          ))}
        </select>
      </label>
      <label>
        Part
        <input
          required
          maxLength={80}
          list="rebar-parts"
          value={part}
          disabled={busy}
          onChange={(event) => {
            setPart(event.target.value);
          }}
        />
        <datalist id="rebar-parts">
          {parts.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>
      <label>
        STRIDE
        <select
          value={stride}
          disabled={busy}
          onChange={(event) => {
            setStride(event.target.value as Stride);
          }}
        >
          {(Object.keys(STRIDE_NAMES) as Stride[]).map((letter) => (
            <option key={letter} value={letter}>
              {STRIDE_NAMES[letter]}
            </option>
          ))}
        </select>
      </label>
      <LevelPicker
        label="Likelihood"
        value={likelihood}
        busy={busy}
        onChange={setLikelihood}
      />
      <LevelPicker
        label="Impact"
        value={impact}
        busy={busy}
        onChange={setImpact}
      />
      <TextFields fields={text} busy={busy} onChange={setText} />
      <div className="form-buttons">
        <button type="submit" className="primary" disabled={busy}>
          Add threat
        </button>
        <button type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function LevelPicker({
  label,
  value,
  busy,
  onChange,
}: {
  label: string;
  value: Level;
  busy: boolean;
  onChange: (level: Level) => void;
}): ReactElement {
  return (
    <label>
      {label}
      <select
        value={value}
        disabled={busy}
        onChange={(event) => {
          onChange(event.target.value as Level);
        }}
      >
        {LEVELS.map((level) => (
          <option key={level} value={level}>
            {level}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The text fields as typed: lists are one entry per line. */
interface Fields {
  title: string;
  attackStory: string;
  mitigation: string;
  acceptanceCriteria: string;
}

function toFields(text: ThreatText): Fields {
  return {
    title: text.title,
    attackStory: text.attackStory.join("\n"),
    mitigation: text.mitigation,
    acceptanceCriteria: text.acceptanceCriteria.join("\n"),
  };
}

/** Back to threat text. The server checks the limits and blank lines. */
function fromFields(fields: Fields): ThreatText {
  return {
    title: fields.title,
    attackStory: fields.attackStory.split("\n"),
    mitigation: fields.mitigation,
    acceptanceCriteria: fields.acceptanceCriteria.split("\n"),
  };
}

function TextFields({
  fields,
  busy,
  onChange,
}: {
  fields: Fields;
  busy: boolean;
  onChange: (fields: Fields) => void;
}): ReactElement {
  const set =
    (key: keyof Fields) =>
    (event: { target: { value: string } }): void => {
      onChange({ ...fields, [key]: event.target.value });
    };
  return (
    <>
      <label>
        Title
        <input
          required
          maxLength={120}
          value={fields.title}
          disabled={busy}
          onChange={set("title")}
        />
      </label>
      <label>
        Attack story, one step per line (up to 5)
        <textarea
          required
          rows={4}
          value={fields.attackStory}
          disabled={busy}
          onChange={set("attackStory")}
        />
      </label>
      <label>
        Fix
        <textarea
          required
          rows={2}
          maxLength={240}
          value={fields.mitigation}
          disabled={busy}
          onChange={set("mitigation")}
        />
      </label>
      <label>
        Acceptance criteria, one per line (up to 4)
        <textarea
          required
          rows={3}
          value={fields.acceptanceCriteria}
          disabled={busy}
          onChange={set("acceptanceCriteria")}
        />
      </label>
    </>
  );
}
