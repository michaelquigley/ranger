import type { V2SavedFilters } from "./api";
import { divide, grouped, join } from "./expression";
import type { ViewName } from "./v2drag";

// Foundation is a saved filter chosen for a view, with the terms added to it.
// expression is what the name stood for when it was chosen. the address holds
// the two joined as one filter, and the history entry holds them apart.
export type Foundation = { name: string; expression: string; rest: string };

// Working is the filter a view is on.
export type Working = { text: string; foundation?: Foundation };

// joined puts two selections and a list of fields on one line. each selection
// keeps to itself, so the second can only narrow the first.
function joined(selection: string, rest: string, list: string): string {
  if (!selection.trim() || !rest.trim()) return join(selection, rest, list);
  return join(grouped(selection), grouped(rest), list);
}

// whole is the one expression a foundation and its terms make. the terms
// narrow what it selects and leave its fields last.
export function whole({ expression, rest }: Foundation): string {
  if (!rest.trim()) return expression;
  const { selection, list } = divide(expression);
  return joined(selection.trim(), rest, list);
}

// lineOf is what the line itself holds: the whole filter, or what a
// foundation keeps outside its brackets, which is the terms added to it and
// its fields. the space ahead of the fields is there to type in.
export function lineOf({ text, foundation }: Working): string {
  if (!foundation) return text;
  const { list } = divide(foundation.expression);
  return list ? `${foundation.rest} ${list}` : foundation.rest;
}

// retyped is the filter once the line reads next, and where the caret goes. a
// foundation holds while only its terms change. editing its fields leaves the
// whole filter as ordinary text.
export function retyped({ foundation }: Working, next: string, caret: number): { to: Working; caret: number } {
  if (!foundation) return { to: { text: next }, caret };
  const { selection, list } = divide(foundation.expression);
  const terms = next.endsWith(list) ? next.slice(0, next.length - list.length) : undefined;
  if (terms !== undefined && !divide(terms).list) {
    const narrower = { ...foundation, rest: list ? terms.replace(/ $/, "") : terms };
    return { to: { text: whole(narrower), foundation: narrower }, caret };
  }
  const typed = divide(next);
  const text = joined(selection.trim(), typed.list ? typed.selection.replace(/ $/, "") : typed.selection, typed.list);
  return { to: { text }, caret: Math.max(0, text.length - (next.length - caret)) };
}

// detached is the text left when a foundation's own selection is edited: the
// copy, the added terms and the fields on one line, the selections still kept
// to themselves. one that held an OR keeps its parentheses while it is
// retyped. shift is how far the edited text moved along the line.
export function detached({ expression, rest }: Foundation, edited: string): { text: string; shift: number } {
  const { selection, list } = divide(expression);
  if (!edited.trim() || !rest.trim()) return { text: join(edited, rest, list), shift: 0 };
  const own = selection.trim();
  const wrap = grouped(own) !== own || grouped(edited) !== edited;
  return { text: join(wrap ? `(${edited})` : edited, grouped(rest), list), shift: wrap ? 1 : 0 };
}

// columnOn puts a diagnostic's column in the whole filter at the place the
// operator sees it: along the line, or within the brackets.
export function columnOn(working: Working, column: number): number {
  const { foundation } = working;
  if (!foundation) return column;
  const { selection, list } = divide(foundation.expression);
  const length = (text: string) => [...text].length;
  const listed = column - (length(whole(foundation)) - length(list));
  if (list && listed > 0) return length(lineOf(working)) - length(list) + listed;
  const own = selection.trim();
  if (!own || !foundation.rest.trim()) return column;
  const before = length(grouped(own)) + 1 + (grouped(foundation.rest) === foundation.rest ? 0 : 1);
  return column > before ? column - before : column;
}

// describes says whether the foundation still accounts for the filter in the
// address, under the name it was chosen by. where it does not, the filter is
// only text.
export function describes(foundation: Foundation | undefined, filter: string, saved?: V2SavedFilters): boolean {
  if (!foundation || whole(foundation) !== filter) return false;
  return !saved || saved.entries.some((e) => e.name === foundation.name && e.expression === foundation.expression);
}

// choose starts a view fresh on a saved filter. one that cannot be read opens
// as text, to be repaired.
export function choose(entry: V2SavedFilters["entries"][number]): Working {
  if (entry.error) return { text: entry.expression };
  return { text: entry.expression, foundation: { name: entry.name, expression: entry.expression, rest: "" } };
}

// opening is what a view opens on, and why when its default cannot be used.
export function opening(saved: V2SavedFilters, view: ViewName): Working & { problem?: string } {
  const name = saved.defaults[view];
  if (!name) return { text: "" };
  const entry = saved.entries.find((e) => e.name === name);
  if (!entry) return { text: "", problem: `the ${view} opens on ${name}, and no saved filter has that name. showing everything` };
  if (!entry.error) return choose(entry);
  const { column, message } = entry.error;
  return { text: "", problem: `the ${view} opens on ${name}, which cannot be read. showing everything. column ${column}: ${message}` };
}
