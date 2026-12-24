import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { V2Api, V2FilterError, V2Outcome, V2SavedFilters, V2View } from "./api";
import { choices, complete, completions, divide, wordAt } from "./expression";
import { choose, columnOn, detached, lineOf, opening, retyped, type Working } from "./foundation";

type FilterProps = {
  view: V2View;
  // held is a draft open over the view, which the filter must not change.
  held: boolean;
  // working is the address's filter, as typed, and the saved filter it stands
  // on when there is one.
  working: Working;
  goTo: (to: Working, mode?: "push" | "replace") => void;
  // saved is missing until the project has loaded.
  saved?: V2SavedFilters;
  filterApi: V2Api;
  apply: (outcome: V2Outcome) => boolean;
  onRenamed: (from: string, to: string) => void;
  // terms are the completion choices the server named for this project.
  terms: string[];
  // displayNames are the same for what follows the |.
  displayNames: string[];
  count: string;
  error?: V2FilterError;
};

const listId = "view-filter-terms";
const optionId = (i: number) => `view-filter-term-${i}`;

// ViewFilter is the one line of text that narrows the roadmap or the queue and
// lists the fields to show, under the names of the saved filters. the text
// lives in the address, so Back, a reload and a shared link all carry it.
// completion offers and never insists: Enter and Tab take a term only once the
// arrows have picked one.
//
// what a chosen saved filter selects stands in brackets ahead of the line, and
// its fields stay on the line. the brackets are only typography: they show the
// selection until something is typed after it, then fold down to the name, and
// a click unfolds them. editing inside them, or editing the fields, makes the
// whole line ordinary text again, a copy the name has no part in.
export function ViewFilter({ view, held, working, goTo, saved, filterApi, apply, onRenamed, terms, displayNames, count, error }: FilterProps) {
  const { foundation } = working;
  const text = lineOf(working);
  // selection is what the brackets hold. a saved list of fields has none.
  const selection = foundation ? divide(foundation.expression).selection.trim() : "";
  const input = useRef<HTMLInputElement>(null);
  const [caret, setCaret] = useState(0);
  const [picked, setPicked] = useState(-1);
  // the list opens on the word being typed. ArrowDown opens it on demand,
  // with every term when there is no word to go by.
  const [list, setList] = useState<"closed" | "typed" | "asked">("closed");
  const textEdit = useRef<string | null>(null);
  const place = useRef<number | null>(null);
  const [unfolded, setUnfolded] = useState(false);
  // the name form, holding the file version it opened on.
  const [saving, setSaving] = useState<string | null>(null);

  const word = wordAt(text, caret);
  const possible = choices(text, caret, terms, displayNames);
  const offered = list === "closed" ? [] : list === "asked" && !word.text ? possible : completions(possible, word.text);
  const open = offered.length > 0;

  // one history step for each continuous edit keeps Back useful while typing.
  const edit = (to: Working) => {
    goTo(to, textEdit.current === working.text ? "replace" : "push");
    textEdit.current = to.text;
    setPicked(-1);
  };
  // the line can come back different from what was typed, and then the caret
  // has to be put back.
  const change = (next: string, at: number) => {
    const { to, caret } = retyped(working, next, at);
    if (lineOf(to) !== next) place.current = caret;
    edit(to);
  };

  // detach leaves the edited selection and the rest of the filter as one line
  // of text, with the caret where it was.
  const detach = (edited: string, at: number) => {
    if (!foundation) return;
    const { text: joined, shift } = detached(foundation, edited);
    place.current = at + shift;
    setUnfolded(false);
    setList("typed");
    edit({ text: joined });
  };

  const take = (term: string) => {
    const next = complete(text, word, term);
    place.current = next.caret;
    setList("closed");
    change(next.text, next.caret);
  };

  useLayoutEffect(() => {
    if (place.current === null) return;
    input.current?.focus();
    input.current?.setSelectionRange(place.current, place.current);
    setCaret(place.current);
    place.current = null;
  });

  useLayoutEffect(() => {
    if (picked < 0) return;
    input.current?.parentElement?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [picked]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        if (e.key === "ArrowDown") setList("asked");
        return;
      }
      const step = e.key === "ArrowDown" ? 1 : -1;
      setPicked((at) => Math.max(-1, Math.min(offered.length - 1, at + step)));
    } else if ((e.key === "Enter" || e.key === "Tab") && open && picked >= 0) {
      e.preventDefault();
      take(offered[picked]);
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      setList("closed");
      setPicked(-1);
    } else if (e.key === "Backspace" && selection && !e.repeat && !e.currentTarget.selectionEnd) {
      e.preventDefault();
      place.current = 0;
      edit({ text: text.trimStart() });
    }
  };

  // choosing a name starts fresh, ready to be narrowed ahead of its fields.
  const start = (to: Working) => {
    textEdit.current = null;
    place.current = 0;
    goTo(to);
  };

  // under the line it takes a row of its own and moves the view down. the
  // menu covers that row, so while it is open the message is its footer, and
  // the view stays where it is as a term is finished.
  const diagnostic = error && (
    <p className="view-filter-error" role="alert">
      column {columnOn(working, error.column)}: {error.message}
    </p>
  );

  const problem = saved && !working.text.trim() ? opening(saved, view).problem : undefined;
  const plain = foundation && !foundation.rest.trim();
  const named = (name: string) => saved?.entries.some((e) => e.name === name);

  return (
    <div className="view-filter" inert={held}>
      {saved && saved.entries.length > 0 && (
        <SavedNames
          saved={saved}
          current={foundation?.name ?? (working.text.trim() ? null : everything)}
          onChoose={start}
          filterApi={filterApi}
          apply={apply}
          onRenamed={onRenamed}
        />
      )}
      <div className="view-filter-line">
        <div className="view-filter-field">
          {foundation && selection && (
            <span className="foundation" title={`${foundation.name}. Backspace at the start of the line takes it away`}>
              {"[ "}
              {plain || unfolded ? (
                <input
                  type="text"
                  aria-label={`${foundation.name}, its expression`}
                  autoFocus={unfolded}
                  spellCheck={false}
                  style={{ width: `${selection.length}ch` }}
                  value={selection}
                  onChange={(e) => detach(e.currentTarget.value, e.currentTarget.selectionStart ?? 0)}
                  onBlur={() => setUnfolded(false)}
                />
              ) : (
                <button type="button" aria-label={`show what ${foundation.name} stands for`} onClick={() => setUnfolded(true)}>
                  {foundation.name}
                </button>
              )}
              {" ]"}
            </span>
          )}
          <input
            ref={input}
            type="text"
            aria-label={`filter the ${view}`}
            placeholder={foundation ? "narrow it" : "words, tag:defect, -state:inbox | tags progress"}
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && picked >= 0 ? optionId(picked) : undefined}
            aria-invalid={error ? true : undefined}
            value={text}
            onChange={(e) => {
              const { value } = e.currentTarget;
              const at = e.currentTarget.selectionStart ?? value.length;
              setCaret(at);
              setList("typed");
              change(value, at);
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
            onKeyDown={onKeyDown}
            onBlur={() => {
              textEdit.current = null;
              setList("closed");
              setPicked(-1);
            }}
          />
          {open && (
            // a press anywhere in it leaves the caret in the input.
            <div className="view-filter-menu" onMouseDown={(e) => e.preventDefault()}>
              <ul id={listId} role="listbox" aria-label="filter terms">
                {offered.map((term, i) => (
                  <li key={term} id={optionId(i)} role="option" aria-selected={i === picked} onClick={() => take(term)}>
                    {term}
                  </li>
                ))}
              </ul>
              {diagnostic}
            </div>
          )}
        </div>
        {saving !== null ? (
          <NameForm
            label="save this filter as"
            verb={(name) => (named(name) ? "replace" : "save")}
            send={(name) => filterApi.saveFilter(name, working.text.trim(), saving)}
            apply={apply}
            onDone={(name) => {
              const expression = working.text.trim();
              goTo({ text: expression, foundation: { name, expression, rest: "" } }, "replace");
            }}
            onClose={() => setSaving(null)}
          />
        ) : (
          working.text && (
            <>
              <button type="button" onClick={() => goTo({ text: "" })}>
                clear
              </button>
              {saved?.version && (
                <button type="button" disabled={Boolean(error || plain || !working.text.trim())} onClick={() => setSaving(saved.version ?? null)}>
                  save
                </button>
              )}
            </>
          )
        )}
        <span className="count" role="status">
          {count}
        </span>
      </div>
      {!open && diagnostic}
      {problem && <p className="view-filter-error">{problem}</p>}
      {saved?.error && <p className="view-filter-error">saved filters are unavailable. {saved.error}</p>}
    </div>
  );
}

const everything = "Everything";

// settle sends one write of the saved filters and shows what came of it.
async function settle(sent: Promise<V2Outcome>, apply: (outcome: V2Outcome) => boolean): Promise<V2Outcome["kind"]> {
  const outcome = await sent.catch((err): V2Outcome => ({ kind: "fault", message: err instanceof Error ? err.message : String(err) }));
  apply(outcome);
  return outcome.kind;
}

type NameFormProps = {
  label: string;
  initial?: string;
  verb: (name: string) => string;
  send: (name: string) => Promise<V2Outcome>;
  apply: (outcome: V2Outcome) => boolean;
  onDone: (name: string) => void;
  onClose: () => void;
};

// NameForm asks for a name. it stays open on a refusal, which another name
// may settle, and closes on a conflict: it was opened on a file that has
// changed since, and has to be opened again on the one there is.
function NameForm({ label, initial = "", verb, send, apply, onDone, onClose }: NameFormProps) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const wanted = name.trim();
    if (busy || !wanted) return;
    setBusy(true);
    const kind = await settle(send(wanted), apply);
    setBusy(false);
    if (kind === "ok") onDone(wanted);
    if (kind === "ok" || kind === "conflict") onClose();
  };
  return (
    <form className="name-form" onSubmit={(e) => void submit(e)} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <input
        type="text"
        aria-label={label}
        placeholder="name"
        autoFocus
        autoComplete="off"
        spellCheck={false}
        readOnly={busy}
        value={name}
        onChange={(e) => setName(e.currentTarget.value)}
      />
      <button type="submit" disabled={busy || !name.trim()}>
        {verb(name.trim())}
      </button>
      <button type="button" onClick={onClose}>
        cancel
      </button>
    </form>
  );
}

type SavedNamesProps = {
  saved: V2SavedFilters;
  // current is the name the view stands on, or null for a filter with none.
  current: string | null;
  onChoose: (to: Working) => void;
  filterApi: V2Api;
  apply: (outcome: V2Outcome) => boolean;
  onRenamed: (from: string, to: string) => void;
};

// SavedNames is the project's filters by name, in the file's order, after the
// one that is always there. each has a menu of what can be done with it.
function SavedNames({ saved, current, onChoose, filterApi, apply, onRenamed }: SavedNamesProps) {
  const [menu, setMenu] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ name: string; version: string } | null>(null);
  const version = saved.version ?? "";
  const act = (sent: Promise<V2Outcome>) => {
    setMenu(null);
    void settle(sent, apply);
  };
  return (
    <nav className="saved-names" aria-label="saved filters">
      <button type="button" aria-current={current === everything} onClick={() => onChoose({ text: "" })}>
        {everything}
      </button>
      {saved.entries.map((entry) => {
        const { name } = entry;
        if (renaming?.name === name) {
          return (
            <NameForm
              key={name}
              label={`rename ${name}`}
              initial={name}
              verb={() => "rename"}
              send={(to) => filterApi.renameFilter(name, to, renaming.version)}
              apply={apply}
              onDone={(to) => onRenamed(name, to)}
              onClose={() => setRenaming(null)}
            />
          );
        }
        return (
          <span
            key={name}
            className="saved-name"
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setMenu(null)}
            onKeyDown={(e) => e.key === "Escape" && setMenu(null)}
          >
            <button
              type="button"
              className={entry.error ? "unreadable" : undefined}
              title={entry.error ? `cannot be read. column ${entry.error.column}: ${entry.error.message}` : entry.expression}
              aria-current={current === name}
              onClick={() => onChoose(choose(entry))}
            >
              {name}
            </button>
            <button
              type="button"
              className="saved-name-more"
              aria-label={`${name} menu`}
              aria-haspopup="menu"
              aria-expanded={menu === name}
              onClick={() => setMenu(menu === name ? null : name)}
            >
              ▾
            </button>
            {menu === name && (
              <span className="saved-name-menu" role="menu">
                {(["roadmap", "queue"] as const).map((each) => {
                  const chosen = saved.defaults[each] === name;
                  return (
                    <button
                      key={each}
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={chosen}
                      onClick={() => act(filterApi.setDefaultFilter(each, chosen ? undefined : name, version))}
                    >
                      <span className="tick">{chosen && "✓"}</span>open {each} on this
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(null);
                    setRenaming({ name, version });
                  }}
                >
                  <span className="tick" />
                  rename
                </button>
                <button type="button" role="menuitem" onClick={() => act(filterApi.removeFilter(name, version))}>
                  <span className="tick" />
                  remove
                </button>
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
