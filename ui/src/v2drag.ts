import type { V2Lane, V2State } from "./api";

// the drop rule both v2 views and every lane share. a drop on an item
// names that item and the side of it the pointer is on, and the workspace
// ranks the dropped item there. a drop on the lane itself, its header or
// background, asks for the lane and nothing else. what a placement means
// for the order file is the workspace's to work out: the lanes shown here
// can leave items out. pure, so vitest pins it.

export type ViewName = "roadmap" | "queue";

export type Side = "before" | "after";

export type Neighbor = { neighbor: string; side: Side };

// DropTarget is where a drop would land: a lane, and the neighbor and side
// when the pointer is on an item.
export type DropTarget = { lane: V2State; at?: Neighbor };

// a gesture a drop resolves to: nothing, a placement within the lane, or a
// state change that may also place the item.
export type DropGesture =
  | { kind: "none" }
  | { kind: "place"; at: Neighbor }
  | { kind: "state"; state: V2State; at?: Neighbor };

type Point = { x: number; y: number };
type Box = { top: number; bottom: number; left: number; right: number };

// contains takes the top and left edges and leaves the bottom and right
// ones, so a point on the line between two rows is on one row.
export function contains(box: Box, point: Point): boolean {
  return point.y >= box.top && point.y < box.bottom && point.x >= box.left && point.x < box.right;
}

// sideAt is the half of an item the pointer is on: the upper half drops
// before it, the lower half after it.
export function sideAt(box: Box, point: Point): Side {
  return point.y < (box.top + box.bottom) / 2 ? "before" : "after";
}

export function sameTarget(a: DropTarget | null, b: DropTarget | null): boolean {
  return a?.lane === b?.lane && a?.at?.neighbor === b?.at?.neighbor && a?.at?.side === b?.at?.side;
}

// laneOf finds the lane that holds slug.
export function laneOf(lanes: V2Lane[], slug: string): V2State | undefined {
  return lanes.find((l) => l.items.includes(slug))?.state;
}

// gestureFor reads what a finished drop asks for, from the lane the item
// started in. a placement is asked for even when the lanes shown would not
// change, because an item left out of them could sit in the gap.
export function gestureFor(origin: V2State, target: DropTarget): DropGesture {
  if (target.lane !== origin) return { kind: "state", state: target.lane, at: target.at };
  return target.at ? { kind: "place", at: target.at } : { kind: "none" };
}

// afterDrop is what the view shows until the fresh payload arrives: slug
// beside its neighbor, or at the end of a lane it was dropped on without
// one, since only the payload knows its rank there.
export function afterDrop(lanes: V2Lane[], slug: string, target: DropTarget): V2Lane[] {
  return lanes.map((lane) => {
    const items = lane.items.filter((s) => s !== slug);
    if (lane.state !== target.lane) return items.length === lane.items.length ? lane : { ...lane, items };
    const beside = target.at ? items.indexOf(target.at.neighbor) : -1;
    const index = beside < 0 ? items.length : beside + (target.at?.side === "after" ? 1 : 0);
    return { ...lane, items: [...items.slice(0, index), slug, ...items.slice(index)] };
  });
}
