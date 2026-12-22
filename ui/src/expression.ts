import type { V2Lane, V2Project } from "./api";

// the text side of a v2 filter: finding the word being typed, completing
// it, and adding a term by a click. the server reads the expression and
// decides what it selects, so nothing here says what a term means. pure, so
// vitest pins it.

export type Word = { start: number; end: number; text: string };

// wordsIn splits an expression where the server does: at spaces, and at
// parentheses and quotes. a parenthesis is a word of its own. a quoted
// phrase is one too, with the - and the field name written against it, and a
// quote left open runs to the end.
export function wordsIn(text: string): Word[] {
  const words: Word[] = [];
  for (const m of text.matchAll(/[()]|-?(?:[^\s()":]+:)?"(?:\\["\\]|[^"])*(?:"|$)|[^\s()"]+/g)) {
    words.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
  }
  return words;
}

// wordAt is the word the caret is in or just after, without the - that
// excludes it. it is empty between words.
export function wordAt(text: string, caret: number): Word {
  const word = wordsIn(text).find((w) => w.start < caret && caret <= w.end && w.text !== "(" && w.text !== ")");
  if (!word) return { start: caret, end: caret, text: "" };
  const skip = word.text.startsWith("-") ? 1 : 0;
  return { start: word.start + skip, end: word.end, text: word.text.slice(skip) };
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
// where the caret goes.
export function complete(text: string, word: Word, term: string): { text: string; caret: number } {
  const before = text.slice(0, word.start) + term;
  const after = text.slice(word.end);
  const spaced = /^\s/.test(after);
  return { text: before + (spaced ? "" : " ") + after, caret: before.length + 1 };
}

// termFor writes name:value for an expression, quoting a value that needs
// it, as the server's own terms are written.
export function termFor(name: string, value: string): string {
  return `${name}:${/[\s()"]/.test(value) || !value ? `"${value.replace(/["\\]/g, "\\$&")}"` : value}`;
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

// withTerm narrows an expression by one more term. a term it already has
// changes nothing.
export function withTerm(expression: string, term: string): string {
  const text = expression.trim();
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

// Shown is a project and what the view's filter keeps of it. the project is
// always whole: a drop, a link and an item page work from all of it.
// answered is false until the server has answered the expression this was made
// for. selected is missing then, and when the expression cannot be read. while
// an answer is awaited the shell may show an earlier, answered one instead.
export type Shown = {
  project: V2Project;
  filtering: boolean;
  answered: boolean;
  selected?: ReadonlySet<string>;
};

export function shownBy(project: V2Project, expression: string): Shown {
  if (!expression.trim()) return { project, filtering: false, answered: true };
  const answered = project.filter?.expression === expression;
  const matches = answered ? project.filter?.matches : undefined;
  return { project, filtering: true, answered, selected: matches && new Set(matches) };
}

// visible is what a lane shows, in the lane's own order.
export function visible(shown: Shown, lane: V2Lane): string[] {
  if (!shown.filtering) return lane.items;
  return lane.items.filter((slug) => shown.selected?.has(slug));
}

// tally is a count beside a filter: how many show, of how many there are.
// an empty lane is only empty.
export function tally(shown: Shown, items: number, total: number): string {
  if (!shown.filtering || total === 0) return `${total}`;
  return shown.selected ? `${items} of ${total}` : `– of ${total}`;
}

// tableLanes is the queue's lanes, one with no rows left out. an Inbox that
// holds captures always stays, so a filter never hides that they are waiting.
export function tableLanes(shown: Shown): V2Lane[] {
  return shown.project.queue.filter(
    (lane) => visible(shown, lane).length > 0 || (lane.state === "inbox" && lane.items.length > 0),
  );
}
