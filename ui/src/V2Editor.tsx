import { useRef, useState } from "react";
import type { V2DocumentDiagnostic, V2FieldDiagnostic, V2Item, V2Outcome, V2Suggestions } from "./api";
import {
  conflictText,
  declaredList,
  draftOf,
  editsOf,
  isDirty,
  itemOnly,
  kinds,
  withEntry,
  type Baseline,
  type Draft,
  type ListField,
} from "./editor";
import { labelColor, subsystemColor } from "./labels";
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

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// useInFlight lets one request run at a time: while it runs the draft is
// read-only and a second submission is dropped.
function useInFlight(): [boolean, (run: () => Promise<void>) => Promise<void>] {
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

// StructuredEditor is the pencil's form: title, kind, tags, subsystems,
// milestone and the Markdown body, compared against the baseline it opened
// with and saved as the fields that changed, under the baseline's hash.
// the page's poll is held while it is open, and the baseline never moves.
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
  const [busy, inFlight] = useInFlight();
  const suggestions = item.suggestions;
  const malformed = (field: string) => item.fieldDiagnostics.find((d) => d.field === field);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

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
      <div className="editor-fields">
        <label className="meta-label" htmlFor="editor-title">
          title
        </label>
        <input id="editor-title" value={draft.title} readOnly={busy} onChange={(e) => set({ title: e.target.value })} />

        <label className="meta-label" htmlFor="editor-kind">
          kind
        </label>
        {malformed("kind") ? (
          <Malformed diagnostic={malformed("kind")!} onRaw={requestRaw} busy={busy} />
        ) : (
          <select id="editor-kind" value={draft.kind} disabled={busy} onChange={(e) => set({ kind: e.target.value })}>
            <option value="">unset</option>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        )}

        {(["tags", "subsystems"] as const).map((field) => (
          <ListRow
            key={field}
            field={field}
            draft={draft}
            set={set}
            suggestions={suggestions}
            busy={busy}
            diagnostic={malformed(field)}
            onRaw={requestRaw}
          />
        ))}

        <label className="meta-label" htmlFor="editor-milestone">
          milestone
        </label>
        {malformed("milestone") ? (
          <Malformed diagnostic={malformed("milestone")!} onRaw={requestRaw} busy={busy} />
        ) : (
          <div className="editor-value">
            <div className="entry-row">
              <input
                id="editor-milestone"
                className="meta-mono"
                value={draft.milestone}
                readOnly={busy}
                placeholder="unset"
                onChange={(e) => set({ milestone: e.target.value })}
              />
              {itemOnly(draft.milestone.trim(), declaredList(suggestions, "milestone")) && <span className="item-only">item only</span>}
            </div>
            <Suggested
              values={(declaredList(suggestions, "milestone") ?? []).filter((m) => m !== draft.milestone.trim())}
              busy={busy}
              onPick={(m) => set({ milestone: m })}
            />
          </div>
        )}

        {suggestions.error && (
          <>
            <span className="meta-label">suggestions</span>
            <span className="flag flag-malformed">{suggestions.error}</span>
          </>
        )}
      </div>

      <label className="meta-label" htmlFor="editor-body">
        body
      </label>
      <textarea
        id="editor-body"
        className="raw-editor form-body"
        value={draft.body}
        readOnly={busy}
        onChange={(e) => set({ body: e.target.value })}
        spellCheck={false}
      />

      {choosing ? (
        <div className="panel-row">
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
        <div className="panel-row">
          <button disabled={busy} onClick={() => void save(false)}>
            {busy ? "saving…" : "save"}
          </button>
          <button disabled={busy} onClick={onCancel}>
            cancel
          </button>
          <button disabled={busy} className="raw-switch" onClick={requestRaw}>
            edit raw markdown
          </button>
        </div>
      )}
    </div>
  );
}

// ListRow is tags or subsystems: the entries with their remove buttons and
// "item only" marks, an entry box that Enter adds from, and the project's
// unchosen suggestions in file order.
function ListRow({
  field,
  draft,
  set,
  suggestions,
  busy,
  diagnostic,
  onRaw,
}: {
  field: ListField;
  draft: Draft;
  set: (patch: Partial<Draft>) => void;
  suggestions: V2Suggestions;
  busy: boolean;
  diagnostic: V2FieldDiagnostic | undefined;
  onRaw: () => void;
}) {
  const id = `editor-${field}`;
  const label = (
    <label className="meta-label" htmlFor={id}>
      {field}
    </label>
  );
  if (diagnostic) {
    return (
      <>
        {label}
        <Malformed diagnostic={diagnostic} onRaw={onRaw} busy={busy} />
      </>
    );
  }
  const list = draft[field];
  const textKey = field === "tags" ? "tagText" : "subsystemText";
  const text = draft[textKey];
  const declared = declaredList(suggestions, field);
  const setList = (next: string[]) => set({ [field]: next } as Partial<Draft>);
  const pill = field === "tags" ? "tag-pill" : "subsystem-pill";
  const color = field === "tags" ? labelColor : subsystemColor;
  return (
    <>
      {label}
      <div className="editor-value">
        <div className="entry-row">
          {list.map((value) => (
            <span key={value} className="entry">
              <span className={pill} style={color(value)}>
                {value}
              </span>
              {itemOnly(value, declared) && <span className="item-only">item only</span>}
              <button
                className="entry-remove"
                aria-label={`remove ${value}`}
                disabled={busy}
                onClick={() => setList(list.filter((v) => v !== value))}
              >
                ×
              </button>
            </span>
          ))}
          <input
            id={id}
            className="entry-input"
            value={text}
            readOnly={busy}
            placeholder={field === "tags" ? "add a tag" : "add a subsystem"}
            onChange={(e) => set({ [textKey]: e.target.value } as Partial<Draft>)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || busy) return;
              e.preventDefault();
              set({ [field]: withEntry(list, text), [textKey]: "" } as Partial<Draft>);
            }}
          />
        </div>
        <Suggested values={(declared ?? []).filter((v) => !list.includes(v))} busy={busy} onPick={(v) => setList(withEntry(list, v))} />
      </div>
    </>
  );
}

function Suggested({ values, busy, onPick }: { values: string[]; busy: boolean; onPick: (v: string) => void }) {
  if (values.length === 0) return null;
  return (
    <div className="suggestions">
      {values.map((v) => (
        <button key={v} className="suggestion" disabled={busy} onClick={() => onPick(v)}>
          + {v}
        </button>
      ))}
    </div>
  );
}

// Malformed stands in for a field the reader could not read: its text as
// written, why, and the way to repair it. the form never sends it.
function Malformed({ diagnostic, onRaw, busy }: { diagnostic: V2FieldDiagnostic; onRaw: () => void; busy: boolean }) {
  return (
    <div className="editor-value field-malformed">
      <pre className="field-source">{diagnostic.source}</pre>
      <span className="flag flag-malformed">{diagnostic.message}</span>
      <button disabled={busy} onClick={onRaw}>
        edit raw markdown
      </button>
    </div>
  );
}

// RawEditor is "edit raw markdown": the whole index.md, saved verbatim under
// the hash it opened with. a refusal keeps the draft open; a save or a
// cancel returns to the item page.
export function RawEditor({
  slug,
  raw,
  actions,
  onDone,
}: {
  slug: string;
  raw: RawDraft;
  actions: V2Actions;
  onDone: () => void;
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
        onDone();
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
        <button disabled={busy} onClick={onDone}>
          cancel
        </button>
      </div>
    </>
  );
}
