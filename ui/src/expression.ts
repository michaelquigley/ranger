import type { V2Lane, V2Project } from "./api";

// the text side of a v2 filter: finding the word being typed, completing
// it, and adding a term by a click. the server reads the expression and
// decides what it selects, so nothing here says what a term means. an
// expression is a selection and, from an unquoted | on, a list of fields
// and lane options. pure, so vitest pins it.

export type Word = { start: number; end: number; text: string };

// wordsIn splits an expression where the server does: at spaces, and at
// parentheses, quotes and a |. a parenthesis or a | is a word of its own. a
// quoted phrase is one too, with the - and the field name written against it,
// and a quote left open runs to the end.
export function wordsIn(text: string): Word[] {
  const words: Word[] = [];
  for (const m of text.matchAll(/[()|]|-?(?:[^\s()|":]+:)?"(?:\\["\\]|[^"])*(?:"|$)|[^\s()|"]+/g)) {
    words.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
  }
  return words;
}

// divide takes an expression apart: what selects, and the list of fields with
// the | it starts at. the list is empty when there is no |.
export function divide(text: string): { selection: string; list: string } {
  const at = wordsIn(text).find((w) => w.text === "|")?.start ?? text.length;
  return { selection: text.slice(0, at), list: text.slice(at) };
}

// join is the parts of an expression that say anything, a space between them.
export function join(...parts: string[]): string {
  return parts.filter((part) => part.trim()).join(" ");
}

// wordAt is the word the caret is in or just after, without the - that
// excludes it. it is empty between words. a quote still open would run on
// through a list of fields, so its word stops at the caret.
export function wordAt(text: string, caret: number): Word {
  const word = wordsIn(text).find((w) => w.start < caret && caret <= w.end && !/^[()|]$/.test(w.text));
  if (!word) return { start: caret, end: caret, text: "" };
  const start = word.start + (word.text.startsWith("-") ? 1 : 0);
  const open = /^[^"]*"(?:\\["\\]|[^"])*$/.test(word.text);
  const end = open ? caret : word.end;
  return { start, end, text: text.slice(start, end) };
}

// choices are what the word at the caret can become: a field not yet listed
// after the |, and a term before it.
export function choices(text: string, caret: number, terms: string[], fields: string[]): string[] {
  const { selection, list } = divide(text);
  if (!list || caret <= selection.length) return terms;
  const listed = wordsIn(list).map((w) => w.text);
  return fields.filter((name) => !listed.includes(name));
}

const bare = (text: string) => text.toLowerCase().replace(/["\\]/g, "");

// completions are the terms a word could become: those that start as it
// does, then those with it inside. a word that is already a term, or an
// operator, has none.
export function completions(terms: string[], word: string): string[] {
  const typed = bare(word);
  if (!typed || word === "AND" || word === "OR" || terms.includes(word)) return [];
  const starting = terms.filter((t) => bare(t).startsWith(typed));
  const inside = typed.length < 2 ? [] : terms.filter((t) => !bare(t).startsWith(typed) && bare(t).includes(typed));
  return [...starting, ...inside];
}

// complete puts term in the place of word, with a space after it, and says
// where the caret goes. ahead of a | there is a space for each side.
export function complete(text: string, word: Word, term: string): { text: string; caret: number } {
  const before = text.slice(0, word.start) + term;
  const after = text.slice(word.end);
  if (/^\s*\|/.test(after)) return { text: `${before}  ${after.trimStart()}`, caret: before.length + 1 };
  const spaced = /^\s/.test(after);
  return { text: before + (spaced ? "" : " ") + after, caret: before.length + 1 };
}

// termFor writes name:value for an expression, quoting a value that needs
// it, as the server's own terms are written.
export function termFor(name: string, value: string): string {
  return `${name}:${/[\s()|"]/.test(value) || !value ? `"${value.replace(/["\\]/g, "\\$&")}"` : value}`;
}

// grouped puts parentheses around an expression with an OR at its top level,
// so that terms beside it apply to all of it. text that is not finished, with
// an operator last or a parenthesis unmatched, is left as it is: the server
// refuses it either way, and then at a place the operator typed.
export function grouped(text: string): string {
  let depth = 0;
  let either = false;
  let last = "";
  for (const word of wordsIn(text)) {
    last = word.text;
    if (last === "(") depth++;
    else if (last === ")" && --depth < 0) return text;
    else if (depth === 0 && last === "OR") either = true;
  }
  return either && depth === 0 && last !== "OR" && last !== "AND" ? `(${text})` : text;
}

// withTerm narrows an expression's selection by one more term. a term it
// already has changes nothing, and nor does any term change what is listed.
export function withTerm(expression: string, term: string): string {
  const { selection, list } = divide(expression.trim());
  return join(narrowed(selection.trim(), term), list);
}

function narrowed(text: string, term: string): string {
  if (!text) return term;
  const group = grouped(text);
  if (group !== text) return `${group} ${term}`;
  let depth = 0;
  for (const word of wordsIn(text)) {
    if (word.text === "(") depth++;
    else if (word.text === ")") depth--;
    else if (depth === 0 && word.text === term) return text;
  }
  return `${text} ${term}`;
}

// Shown is a project, what the view's filter keeps of it and the fields it
// lists, in order, all from one answer. a drag begun before the last drop's
// read is in keeps the items and fields in view over the write's own project.
// the project is always whole: a drop, a link and an item page work from all
// of it.
// answered is false until the server has answered the expression this was made
// for. selected is missing then, and when the expression cannot be read. while
// an answer is awaited the shell may show an earlier, answered one instead.
export type Shown = {
  project: V2Project;
  filtering: boolean;
  answered: boolean;
  selected?: ReadonlySet<string>;
  fields: string[];
  hide: string[];
};

export function shownBy(project: V2Project, expression: string): Shown {
  if (!expression.trim()) return { project, filtering: false, answered: true, fields: project.fields, hide: [] };
  const answer = project.filter?.expression === expression ? project.filter : undefined;
  const matches = answer?.matches;
  return {
    project,
    // a list of fields alone leaves nothing out.
    filtering: !matches || divide(expression).selection.trim() !== "",
    answered: answer !== undefined,
    selected: matches && new Set(matches),
    fields: answer?.fields ?? project.fields,
    hide: answer?.hide ?? [],
  };
}

// matchingItems keeps lane order even when the view hides the entire lane.
export function matchingItems(shown: Shown, lane: V2Lane): string[] {
  if (!shown.filtering) return lane.items;
  return lane.items.filter((slug) => shown.selected?.has(slug));
}

// tally is a count beside a filter: how many show, of how many there are.
// an empty lane is only empty.
export function tally(shown: Shown, items: number, total: number): string {
  if (!shown.filtering || total === 0) return `${total}`;
  return shown.selected ? `${items} of ${total}` : `– of ${total}`;
}

// While dragging, use the whole view instead so any lane can take a drop.
export function lanesFor(shown: Shown, view: "roadmap" | "queue"): V2Lane[] {
  const omitEmpty = view === "queue" || shown.hide.includes("empty");
  return shown.project[view].filter((lane) => {
    if (lane.state === "inbox") {
      return !shown.hide.includes("inbox") && (view === "roadmap" || lane.items.length > 0);
    }
    return !omitEmpty || matchingItems(shown, lane).length > 0;
  });
}
