import type { V2SavedFilters } from "./api";
import { grouped } from "./expression";
import type { ViewName } from "./v2drag";

// Foundation is a saved filter chosen for a view, with the terms added to it.
// expression is what the name stood for when it was chosen. the address holds
// the two joined as one filter, and the history entry holds them apart.
export type Foundation = { name: string; expression: string; rest: string };

// Working is the filter a view is on.
export type Working = { text: string; foundation?: Foundation };

// whole is the one expression a foundation and its terms make. each side
// keeps to itself, so the terms can only narrow.
export function whole({ expression, rest }: Foundation): string {
  return rest.trim() ? `${grouped(expression)} ${grouped(rest)}` : expression;
}

// detached is the text left when a foundation's own expression is edited: the
// copy and the added terms on one line, still kept to themselves. an
// expression that held an OR keeps its parentheses while it is retyped. shift
// is how far the edited text moved along the line.
export function detached({ expression, rest }: Foundation, edited: string): { text: string; shift: number } {
  if (!rest.trim()) return { text: edited, shift: 0 };
  if (!edited.trim()) return { text: rest, shift: 0 };
  const wrap = grouped(expression) !== expression || grouped(edited) !== edited;
  return { text: `${wrap ? `(${edited})` : edited} ${grouped(rest)}`, shift: wrap ? 1 : 0 };
}

// before is how many characters whole puts ahead of the added terms, which is
// how far a diagnostic's column is from the one the operator sees.
export function before({ expression, rest }: Foundation): number {
  return [...grouped(expression)].length + 1 + (grouped(rest) === rest ? 0 : 1);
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
