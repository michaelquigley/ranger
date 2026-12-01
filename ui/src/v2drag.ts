import type { V2ItemSummary, V2State, V2View } from "./api";
import { itemOf } from "./v2";

// the drop arithmetic for a v2 view. a view file is one flat list of
// slugs across every lane, so a drop never says "index n of lane x": it
// says "directly after this slug", or "directly before this one", taken
// from the dropped item's neighbors in its lane after the drop. a move
// within one lane then never reorders another lane's members. pure, so
// vitest pins it.

export type ViewName = "roadmap" | "queue";

// Anchor is the wire's placement: before one slug's line, after one, or
// the end of the file with neither.
export type Anchor = { before?: string; after?: string };

// a gesture a drop resolves to: nothing, a re-rank within the lane, or a
// state change that may also place the item in the view it was dragged in.
export type DropGesture =
  | { kind: "none" }
  | { kind: "place"; anchor: Anchor }
  | { kind: "state"; state: V2State; place?: Anchor };

// isPositional says whether a lane's order is the view file's. Horizon
// and Pending keep list order; the Inbox, Building and Evaluating are
// sorted by the model, so a drop there takes no position.
export function isPositional(state: V2State): boolean {
  return state === "horizon" || state === "pending";
}

// anchorAt is the anchor that puts slug where it stands in lane: after
// the slug above it, else before the slug below it, else the end.
export function anchorAt(lane: string[], slug: string): Anchor {
  const i = lane.indexOf(slug);
  if (i > 0) return { after: lane[i - 1] };
  if (i === 0 && lane.length > 1) return { before: lane[1] };
  return {};
}

// moveWithin moves slug to the position over holds, the way a sortable
// list moves it: down past over when it came from above, up before over
// when it came from below.
export function moveWithin(lane: string[], slug: string, over: string): string[] {
  const from = lane.indexOf(slug);
  const to = lane.indexOf(over);
  if (from < 0 || to < 0 || from === to) return lane;
  const next = lane.filter((s) => s !== slug);
  next.splice(to, 0, slug);
  return next;
}

// insertAt puts slug into lane at index, taking it out of wherever it was.
export function insertAt(lane: string[], slug: string, index: number): string[] {
  const next = lane.filter((s) => s !== slug);
  next.splice(Math.max(0, Math.min(index, next.length)), 0, slug);
  return next;
}

// dateOrder is the model's: equal dates fall to the slug, an undated item
// goes last, and otherwise oldest or newest first.
function dateOrder(a: string, b: string, slugA: string, slugB: string, newestFirst: boolean): number {
  if (a === b) return slugA < slugB ? -1 : slugA > slugB ? 1 : 0;
  if (!a) return 1;
  if (!b) return -1;
  return newestFirst ? (a > b ? -1 : 1) : a < b ? -1 : 1;
}

// sortLane orders a sorted lane as the model does, so a card dropped into
// one shows where the fresh payload will put it. the Inbox runs by
// created, oldest first. Building and Evaluating put what needs you
// first, then since, newest first. moved, when given, is the dropped item
// with since set to today, as the state change will write it.
export function sortLane(
  state: V2State,
  lane: string[],
  items: Record<string, V2ItemSummary>,
  moved?: { slug: string; today: string },
): string[] {
  if (isPositional(state)) return lane;
  const since = (slug: string) => (moved && slug === moved.slug ? moved.today : (itemOf(items, slug)?.since ?? ""));
  const created = (slug: string) => itemOf(items, slug)?.created ?? "";
  const needs = (slug: string) => (itemOf(items, slug)?.needs.length ?? 0) > 0;
  return [...lane].sort((a, b) => {
    if (state === "inbox") return dateOrder(created(a), created(b), a, b, false);
    if (needs(a) !== needs(b)) return needs(a) ? -1 : 1;
    return dateOrder(since(a), since(b), a, b, true);
  });
}

// laneOf finds the lane that holds slug.
export function laneOf(view: V2View, slug: string): V2State | undefined {
  return view.lanes.find((l) => l.items.includes(slug))?.state;
}

// dropInto is the optimistic view while a drag hovers: slug leaves its
// lane and enters dest. a positional lane opens a slot at index; a
// sorted one shows it where the lane's sort puts it.
export function dropInto(
  view: V2View,
  slug: string,
  dest: V2State,
  index: number,
  items: Record<string, V2ItemSummary>,
  today: string,
): V2View {
  const from = laneOf(view, slug);
  return {
    ...view,
    lanes: view.lanes.map((lane) => {
      if (lane.state === dest) {
        if (from === dest && !isPositional(dest)) return lane;
        const placed = insertAt(lane.items, slug, index);
        return { ...lane, items: isPositional(dest) ? placed : sortLane(dest, placed, items, { slug, today }) };
      }
      if (lane.items.includes(slug)) return { ...lane, items: lane.items.filter((s) => s !== slug) };
      return lane;
    }),
  };
}

// gestureFor reads what a finished drop asks of the files, from the lane
// the item started in and its lane in the view after the drop.
//
// within a positional lane, a changed order is a re-rank: one line moves
// in the view file. within a sorted lane nothing changes. across lanes
// the state changes. a move into the Inbox never places, because the
// Inbox ignores the view files. any other cross-lane move places the
// item in the view it was dragged in: at its drop position in Horizon or
// Pending, and with no position in Building or Evaluating, where a line
// the view already holds stays put and a new one goes to the end.
export function gestureFor(origin: V2State, before: string[], dest: V2State, after: string[], slug: string): DropGesture {
  if (origin === dest) {
    if (!isPositional(dest)) return { kind: "none" };
    if (before.length === after.length && before.every((s, i) => s === after[i])) return { kind: "none" };
    return { kind: "place", anchor: anchorAt(after, slug) };
  }
  if (dest === "inbox") return { kind: "state", state: dest };
  return { kind: "state", state: dest, place: isPositional(dest) ? anchorAt(after, slug) : {} };
}

// today is the date a state change writes into since, as the server's
// clock reads it on the same machine.
export function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
