import { useRef, useState, type KeyboardEvent } from "react";
import type { V2DocumentDiagnostic, V2FieldDiagnostic, V2Item, V2Outcome } from "./api";
import {
  conflictText,
  draftOf,
  editsOf,
  isDirty,
  itemOnly,
  suggestionsFor,
  withEntry,
  withField,
  withoutField,
  type Baseline,
  type Draft,
  type FieldDraft,
} from "./editor";
import type { V2Actions } from "./V2Shell";

// RawDraft is what raw mode opens with: the text and the hash from one item
// detail response, and the reader's explanation when the frontmatter could
// not be read as a mapping. the hash stays fixed until the draft closes.
export type RawDraft = { text: string; hash: string; diagnostic?: V2DocumentDiagnostic };

export function rawDraftOf(item: V2Item): RawDraft {
  return { text: item.content, hash: item.hash, diagnostic: item.document };
}

// refusalText is what an editor says when its save does not land. a
// conflict means the hash it carried is stale; anything else is the
// server's reason.
function refusalText(outcome: Exclude<V2Outcome, { kind: "ok" }>): string {
  return outcome.kind === "conflict" ? conflictText : outcome.message;
}

export function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// useInFlight lets one request run at a time: while it runs the draft is
// read-only and a second submission is dropped.
export function useInFlight(): [boolean, (run: () => Promise<void>) => Promise<void>] {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const guard = async (run: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await run();
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return [busy, guard];
}

// StructuredEditor is the pencil's form: the title, the fields the item has a
// value for, and the Markdown body, with one action to add another field. it
// is compared against the baseline it opened with and saved as the fields
// that changed, under the baseline's hash. the page's poll is held while it
// is open, and the baseline never moves.
export function StructuredEditor({
  slug,
  item,
  base,
  actions,
  onSaved,
  onOpenRaw,
  onCancel,
  onClosedWithError,
}: {
  slug: string;
  item: V2Item;
  base: Baseline;
  actions: V2Actions;
  onSaved: () => void;
  onOpenRaw: (raw: RawDraft) => void;
  onCancel: () => void;
  onClosedWithError: (message: string) => void;
}) {
  const api = actions.api;
  const [draft, setDraft] = useState<Draft>(() => draftOf(base));
  const [message, setMessage] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  // the add field menu, and the field it added last, which takes the caret.
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  const [busy, inFlight] = useInFlight();
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const unused = base.fields.map((_, i) => i).filter((i) => !draft.fields[i].shown);

  // save sends the changed fields, then closes the form or, for save and
  // open raw, opens raw mode on the detail read that follows the save.
  const save = (thenRaw: boolean) =>
    inFlight(async () => {
      setMessage(null);
      const edits = editsOf(base, draft);
      const sending = Object.keys(edits).length > 0;
      try {
        if (sending) {
          const outcome = await api.patchFields(slug, edits, base.hash);
          if (outcome.kind !== "ok") {
            setMessage(refusalText(outcome));
            return;
          }
          actions.apply(outcome);
        }
      } catch (err) {
        setMessage(messageOf(err));
        return;
      }
      if (!thenRaw) {
        onSaved();
        return;
      }
      try {
        onOpenRaw(rawDraftOf(await api.fetchItem(slug)));
      } catch (err) {
        if (sending) onClosedWithError(messageOf(err));
        else setMessage(messageOf(err));
      }
    });

  const discardToRaw = () =>
    inFlight(async () => {
      setMessage(null);
      try {
        onOpenRaw(rawDraftOf(await api.fetchItem(slug)));
      } catch (err) {
        setMessage(messageOf(err));
      }
    });

  const requestRaw = () => {
    if (isDirty(base, draft)) setChoosing(true);
    else void discardToRaw();
  };

  return (
    <div className="editor-form">
      {message && <p className="local-notice">{message}</p>}
      {choosing ? (
        <div className="panel-row editor-head">
          <span className="dim">this form has unsaved changes.</span>
          <button disabled={busy} onClick={() => void save(true)}>
            save and open raw
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setChoosing(false);
              void discardToRaw();
            }}
          >
            discard and open raw
          </button>
          <button disabled={busy} onClick={() => setChoosing(false)}>
            stay in the form
          </button>
        </div>
      ) : (
        <div className="editor-head">
          <span>
            <b>{item.summary.state}</b>
            {item.summary.since && ` · since ${item.summary.since}`}
          </span>
          <button className="text-button" disabled={busy} onClick={requestRaw}>
            edit raw markdown
          </button>
        </div>
      )}
      <input
        id="editor-title"
        className="editor-title"
        aria-label="title"
        placeholder="title"
        value={draft.title}
        readOnly={busy}
        onChange={(e) => set({ title: e.target.value })}
      />

      <div className="editor-fields">
        {base.fields.map((field, i) => {
          if (!draft.fields[i].shown) return null;
          return (
            <div key={field.name} className="editor-field">
              <label className="meta-label" htmlFor={fieldId(field.name)}>
                {field.name}
              </label>
              {field.malformed ? (
                <Malformed diagnostic={field.malformed} onRaw={requestRaw} busy={busy} />
              ) : (
                <>
                  <FieldValue
                    field={field}
                    draft={draft.fields[i]}
                    busy={busy}
                    autoFocus={added === i}
                    placeholder={field.name === "tags" ? "add tag" : field.many ? "add value" : "value"}
                    suggest={(typed) => suggestionsFor(field, draft.fields[i], typed).map((value) => ({ value }))}
                    onTake={(value) =>
                      setDraft((d) => withField(d, i, field.many ? { list: withEntry(d.fields[i].list, value), text: "" } : { text: value }))
                    }
                    onChange={(change) => setDraft((d) => withField(d, i, change))}
                  />
                  <button
                    className="text-button"
                    aria-label={`remove ${field.name}`}
                    disabled={busy}
                    onClick={() => setDraft((d) => withoutField(d, i))}
                  >
                    ×
                  </button>
                </>
              )}
            </div>
          );
        })}
        {unused.length > 0 && (
          <div className="add-field">
            <button className="text-button" aria-expanded={adding} disabled={busy} onClick={() => setAdding(!adding)}>
              + add field
            </button>
            {adding &&
              unused.map((i) => (
                <button
                  key={base.fields[i].name}
                  className="text-button meta-mono"
                  disabled={busy}
                  onClick={() => {
                    setAdding(false);
                    setAdded(i);
                    setDraft((d) => withField(d, i, { shown: true }));
                  }}
                >
                  {base.fields[i].name}
                </button>
              ))}
          </div>
        )}
        {item.vocabulary.problems.map((problem) => (
          <p key={problem} className="flag flag-malformed">
            {problem}
          </p>
        ))}
      </div>

      <textarea
        id="editor-body"
        className="raw-editor form-body"
        aria-label="body"
        value={draft.body}
        readOnly={busy}
        onChange={(e) => set({ body: e.target.value })}
        spellCheck={false}
      />

      <div className="panel-row">
        <button disabled={busy} onClick={() => void save(false)}>
          {busy ? "saving…" : "save"}
        </button>
        <button disabled={busy} onClick={onCancel}>
          cancel
        </button>
      </div>
    </div>
  );
}

// a slot can be called body, so the fields' ids are kept apart from the
// form's own.
export const fieldId = (name: string) => `editor-field-${name}`;

// FieldValue is one field's value: a single input, or a list's entries with
// their remove buttons and an entry box that Enter adds from. suggest gives
// the values to offer for what has been typed, each with a note beside it if
// it has one. they open under the input while it has the focus, and float, so
// opening and closing them moves nothing a press might be landing on. as in
// the filter line, Enter takes one only once the arrows have picked it. the
// queue's form over several items uses it too, and says how a value reads.
export function FieldValue({
  field,
  draft,
  busy,
  autoFocus,
  placeholder,
  suggest,
  show = (value) => value,
  onTake,
  onChange,
}: {
  // declared is what an entry is marked "item only" against.
  field: { name: string; many: boolean; declared?: string[] };
  draft: Pick<FieldDraft, "list" | "text">;
  busy: boolean;
  autoFocus: boolean;
  placeholder: string;
  suggest: (typed: string) => { value: string; note?: string }[];
  show?: (value: string) => string;
  onTake: (value: string) => void;
  onChange: (change: { list?: string[]; text?: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  // typed is what narrows the suggestions: nothing until a key is pressed, so
  // a single value shows its alternatives on focus.
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState(-1);
  const id = fieldId(field.name);
  const offered = open && !busy ? suggest(typed) : [];

  const offer = (show: boolean) => {
    setOpen(show);
    setTyped("");
    setPicked(-1);
  };
  const take = (value: string) => {
    onTake(value);
    offer(field.many);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) offer(true);
      else setPicked((at) => Math.max(-1, Math.min(offered.length - 1, at + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && !busy) {
      e.preventDefault();
      if (picked >= 0 && picked < offered.length) take(offered[picked].value);
      else if (field.many) {
        onChange({ list: withEntry(draft.list, draft.text), text: "" });
        offer(true);
      }
    } else if (e.key === "Escape" && offered.length > 0) {
      e.stopPropagation();
      offer(false);
    }
  };

  return (
    <div className="entry-row">
      {field.many &&
        draft.list.map((value) => (
          <span key={value} className="entry">
            <span className="meta-mono">{show(value)}</span>
            {itemOnly(value, field.declared) && <span className="item-only">item only</span>}
            <button
              className="text-button"
              aria-label={`remove ${show(value)}`}
              disabled={busy}
              onClick={() => onChange({ list: draft.list.filter((v) => v !== value) })}
            >
              ×
            </button>
          </span>
        ))}
      <span className="entry-field">
        <input
          id={id}
          className="meta-mono"
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={offered.length > 0}
          aria-controls={`${id}-values`}
          aria-autocomplete="list"
          aria-activedescendant={picked >= 0 && picked < offered.length ? `${id}-value-${picked}` : undefined}
          value={draft.text}
          readOnly={busy}
          placeholder={placeholder}
          onFocus={() => offer(true)}
          onBlur={() => offer(false)}
          onChange={(e) => {
            onChange({ text: e.target.value });
            setOpen(true);
            setTyped(e.target.value);
            setPicked(-1);
          }}
          onKeyDown={onKeyDown}
        />
        {offered.length > 0 && (
          // a press in it leaves the caret in the input.
          <ul id={`${id}-values`} role="listbox" aria-label={`${field.name} suggestions`} onMouseDown={(e) => e.preventDefault()}>
            {offered.map(({ value, note }, i) => (
              <li key={value} id={`${id}-value-${i}`} role="option" aria-selected={i === picked} onClick={() => take(value)}>
                {show(value)}
                {note && <span className="note"> {note}</span>}
              </li>
            ))}
          </ul>
        )}
      </span>
      {!field.many && [draft.text, draft.text.trim()].every((value) => itemOnly(value, field.declared)) && <span className="item-only">item only</span>}
    </div>
  );
}

// Malformed stands in for a field the reader could not read: its text as
// written, why, and the way to repair it. the form never sends it.
function Malformed({ diagnostic, onRaw, busy }: { diagnostic: V2FieldDiagnostic; onRaw: () => void; busy: boolean }) {
  return (
    <div className="field-malformed">
      <pre className="field-source">{diagnostic.source}</pre>
      <span className="flag flag-malformed">{diagnostic.message}</span>
      <button className="text-button" disabled={busy} onClick={onRaw}>
        repair in raw markdown
      </button>
    </div>
  );
}

// RawEditor is "edit raw markdown": the whole index.md, saved verbatim under
// the hash it opened with. a refusal keeps the draft open.
export function RawEditor({
  slug,
  raw,
  actions,
  onSaved,
  onCancel,
}: {
  slug: string;
  raw: RawDraft;
  actions: V2Actions;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(raw.text);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, inFlight] = useInFlight();

  const save = () =>
    inFlight(async () => {
      setMessage(null);
      try {
        const outcome = await actions.api.saveContent(slug, text, raw.hash);
        if (outcome.kind !== "ok") {
          setMessage(refusalText(outcome));
          return;
        }
        actions.apply(outcome);
        onSaved();
      } catch (err) {
        setMessage(messageOf(err));
      }
    });

  return (
    <>
      {raw.diagnostic && (
        <p className="local-notice">
          the frontmatter cannot be read as fields, so this opens the raw file: {raw.diagnostic.message}
        </p>
      )}
      {message && <p className="local-notice">{message}</p>}
      <textarea
        className="raw-editor page-editor"
        value={text}
        readOnly={busy}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
      />
      <div className="panel-row">
        <button disabled={busy} onClick={() => void save()}>
          {busy ? "saving…" : "save"}
        </button>
        <button disabled={busy} onClick={onCancel}>
          cancel
        </button>
      </div>
    </>
  );
}
