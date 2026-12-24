import { useEffect, useRef, useState } from "react";
import type { V2Outcome, V2Project } from "./api";
import {
  batchFields,
  choicesFor,
  instructionFor,
  operationsFor,
  quoted,
  taking,
  type Batch,
  type BatchDraft,
  type BatchField,
  type Instruction,
  type Mark,
  type Operation,
} from "./batch";
import { labelColor } from "./labels";
import { FieldValue, fieldId, messageOf, useInFlight } from "./V2Editor";
import type { V2Actions } from "./V2Shell";

// BatchForm is the queue's form over its picked rows: one line for each field
// to change, what to do to it and with what. the rows under it preview the
// same batch it sends. a refusal stays here with the draft, and any other
// answer goes to onAnswer.
export function BatchForm({
  draft,
  batch,
  api,
  onChange,
  onAnswer,
  onCancel,
}: {
  draft: BatchDraft;
  batch: Batch;
  api: V2Actions["api"];
  onChange: (instructions: Instruction[]) => void;
  onAnswer: (outcome: V2Outcome) => void;
  onCancel: () => void;
}) {
  const { picks, instructions } = draft;
  const vocabulary: V2Project["vocabulary"] = draft.shown.project.vocabulary;
  const fields = batchFields(vocabulary);
  const unused = fields.filter(({ name }) => !instructions.some(({ field }) => field.name === name));
  const [adding, setAdding] = useState(true);
  // the field chosen last, whose input takes the caret.
  const [chosen, setChosen] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, inFlight] = useInFlight();
  // the form itself holds the focus when nothing in it does, so Escape works
  // from the start and after a row is dropped.
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    form.current?.focus();
  }, []);

  const update = (name: string, change: Partial<Instruction>) =>
    onChange(instructions.map((each) => (each.field.name === name ? { ...each, ...change } : each)));
  const add = (field: BatchField) => {
    setAdding(false);
    setChosen(field.name);
    onChange([...instructions, instructionFor(field)]);
  };
  const swap = (from: string, to: string) => {
    const field = unused.find(({ name }) => name === to);
    if (!field) return;
    setChosen(to);
    onChange(instructions.map((each) => (each.field.name === from ? instructionFor(field) : each)));
  };
  const drop = (name: string) => {
    onChange(instructions.filter(({ field }) => field.name !== name));
    form.current?.focus();
  };

  const submit = () =>
    inFlight(async () => {
      setMessage(null);
      let outcome: V2Outcome;
      try {
        outcome = await api.patchMetadata(batch.items);
      } catch (err) {
        // no answer, so the files may have changed or not. never resent.
        outcome = {
          kind: "fault",
          message: `no answer to the change (${messageOf(err)}), so whether it was made is not known; check the items before trying again`,
        };
      }
      if (outcome.kind === "invalid") setMessage(outcome.message);
      else onAnswer(outcome);
    });

  return (
    <div
      ref={form}
      className="batch-form"
      role="group"
      aria-label="edit metadata"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) onCancel();
      }}
    >
      <div className="batch-count">{picks.length} selected</div>
      {message && <p className="local-notice">{message}</p>}
      {instructions.map((instruction) => {
        const { field, operation } = instruction;
        const { name } = field;
        return (
          <div key={name} className="batch-row">
            <select aria-label="field" value={name} disabled={busy} onChange={(e) => swap(name, e.target.value)}>
              {fields
                .filter((each) => each.name === name || unused.includes(each))
                .map((each) => (
                  <option key={each.name}>{each.name}</option>
                ))}
            </select>
            <select
              aria-label={`what to do with ${name}`}
              value={operation}
              disabled={busy}
              onChange={(e) => {
                setChosen("");
                update(name, { operation: e.target.value as Operation });
              }}
            >
              {operationsFor(field).map((each) => (
                <option key={each}>{each}</option>
              ))}
            </select>
            {operation === "clear" ? (
              <span />
            ) : (
              <div>
                <label className="sr-only" htmlFor={fieldId(name)}>{`${name} value`}</label>
                <FieldValue
                  field={operation === "remove" ? { ...field, declared: undefined } : field}
                  draft={instruction}
                  busy={busy}
                  autoFocus={chosen === name}
                  placeholder={field.many && operation !== "remove" ? "add value" : "value"}
                  suggest={(typed) =>
                    choicesFor(instruction, picks, typed).map(({ value, carried }) => ({
                      value,
                      note: carried > 0 ? `on ${carried} of ${picks.length}` : undefined,
                    }))
                  }
                  show={quoted}
                  onTake={(value) => update(name, taking(instruction, value))}
                  onChange={(change) => update(name, { ...change, chosen: false })}
                />
              </div>
            )}
            <button type="button" className="text-button" aria-label={`drop the ${name} change`} disabled={busy} onClick={() => drop(name)}>
              ×
            </button>
          </div>
        );
      })}
      {batch.repairs.map(({ title, field }, i) => (
        <p key={i} className="flag flag-malformed">
          {title}: {field} cannot be read, so it needs repair on the item's page first
        </p>
      ))}
      {vocabulary.problems.map((problem) => (
        <p key={problem} className="flag flag-malformed">
          {problem}
        </p>
      ))}
      <div className="batch-foot">
        <div className="add-field">
          {unused.length > 0 && (
            <button type="button" className="text-button" aria-expanded={adding} disabled={busy} onClick={() => setAdding(!adding)}>
              + add field
            </button>
          )}
          {adding &&
            unused.map((field) => (
              <button key={field.name} type="button" className="text-button meta-mono" disabled={busy} onClick={() => add(field)}>
                {field.name}
              </button>
            ))}
        </div>
        <span className="dim" role="status">
          {batch.changed} of {picks.length} will change
        </span>
        <button type="button" disabled={busy} onClick={onCancel}>
          cancel
        </button>
        <button type="button" disabled={busy || !batch.ready} onClick={() => void submit()}>
          {busy ? "applying…" : "apply"}
        </button>
      </div>
    </div>
  );
}

// Marks previews one field of a picked row: what goes is struck, what comes
// has a plus, and the values keep the order the file will have.
export function Marks({ field, marks }: { field: string; marks: Mark[] }) {
  return (
    <div className="marks">
      {marks.map(({ value, change }, i) => {
        const face =
          field === "tags" ? (
            <span className="tag-pill" style={labelColor(value)}>
              {quoted(value)}
            </span>
          ) : (
            <span className="slot-value">{quoted(value)}</span>
          );
        if (change === "added") return <ins key={i}>+{face}</ins>;
        if (change === "removed") return <del key={i}>{face}</del>;
        return <span key={i}>{face}</span>;
      })}
    </div>
  );
}
