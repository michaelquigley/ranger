import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { V2FilterError } from "./api";
import { complete, completions, wordAt } from "./expression";
import { navigate } from "./nav";
import { viewPath } from "./route";
import type { ViewName } from "./v2drag";

type FilterProps = {
  project: string;
  view: ViewName;
  // expression is the address's filter, as typed.
  expression: string;
  // terms are the completion choices the server named for this project.
  terms: string[];
  count: string;
  error?: V2FilterError;
};

const listId = "view-filter-terms";
const optionId = (i: number) => `view-filter-term-${i}`;

// ViewFilter is the one line of text that narrows the roadmap or the queue.
// the text lives in the address, so Back, a reload and a shared link all
// carry it. completion offers and never insists: Enter and Tab take a term
// only once the arrows have picked one.
export function ViewFilter({ project, view, expression, terms, count, error }: FilterProps) {
  const input = useRef<HTMLInputElement>(null);
  const [caret, setCaret] = useState(0);
  const [picked, setPicked] = useState(-1);
  // the list opens on the word being typed. ArrowDown opens it on demand,
  // with every term when there is no word to go by.
  const [list, setList] = useState<"closed" | "typed" | "asked">("closed");
  const textEdit = useRef<string | null>(null);
  const place = useRef<number | null>(null);

  const word = wordAt(expression, caret);
  const offered = list === "closed" ? [] : list === "asked" && !word.text ? terms : completions(terms, word.text);
  const open = offered.length > 0;

  // one history step for each continuous edit keeps Back useful while typing.
  const change = (text: string) => {
    const href = viewPath(project, view, text);
    navigate(href, textEdit.current === viewPath(project, view, expression) ? "replace" : "push");
    textEdit.current = href;
    setPicked(-1);
  };

  const take = (term: string) => {
    const next = complete(expression, word, term);
    place.current = next.caret;
    setList("closed");
    change(next.text);
  };

  useLayoutEffect(() => {
    if (place.current === null) return;
    input.current?.setSelectionRange(place.current, place.current);
    setCaret(place.current);
    place.current = null;
  }, [expression]);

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
    }
  };

  // under the line it takes a row of its own and moves the view down. the
  // menu covers that row, so while it is open the message is its footer, and
  // the view stays where it is as a term is finished.
  const diagnostic = error && (
    <p className="view-filter-error" role="alert">
      column {error.column}: {error.message}
    </p>
  );

  return (
    <div className="view-filter">
      <div className="view-filter-line">
        <div className="view-filter-field">
          <input
            ref={input}
            type="text"
            aria-label={`filter the ${view}`}
            placeholder="words, kind:defect, -tag:spike"
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && picked >= 0 ? optionId(picked) : undefined}
            aria-invalid={error ? true : undefined}
            value={expression}
            onChange={(e) => {
              setCaret(e.currentTarget.selectionStart ?? e.currentTarget.value.length);
              setList("typed");
              change(e.currentTarget.value);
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
        {expression && (
          <button type="button" onClick={() => navigate(viewPath(project, view, ""))}>
            clear
          </button>
        )}
        <span className="count" role="status">
          {count}
        </span>
      </div>
      {!open && diagnostic}
    </div>
  );
}
