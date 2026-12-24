import { useCallback, useEffect, useRef, useState } from "react";
import {
  PointerSensor,
  getScrollableAncestors,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type DroppableContainer,
} from "@dnd-kit/core";
import type { V2Lane, V2Outcome, V2State } from "./api";
import type { Shown } from "./expression";
import { itemOf } from "./v2";
import { afterDrop, contains, gestureFor, laneOf, sameTarget, sideAt, type DropTarget, type Neighbor, type Side, type ViewName } from "./v2drag";
import type { V2Actions } from "./V2Shell";

const lanePrefix = "lane:";
const isLane = (container: DroppableContainer) => String(container.id).startsWith(lanePrefix);

// showsAt says whether point is on a part of node that its scrolling
// ancestors leave in view. a card scrolled up behind its lane's header is
// not under a pointer on that header.
function showsAt(node: HTMLElement | null, point: { x: number; y: number }): boolean {
  return getScrollableAncestors(node)
    .filter((ancestor) => ancestor !== document.scrollingElement)
    .every((ancestor) => contains(ancestor.getBoundingClientRect(), point));
}

// underPointer is the drag's collision detection: the item the pointer is
// on, with the side, else the lane it is on, else nothing. the dragged
// item's own place counts as its lane.
//
// dnd-kit scrolls whatever holds the first collision's node, and a lane's
// node is outside its own scrolling list. so an item of the lane stands in
// as the id, and data says what the pointer is really on. named by its own
// id, a lane stops scrolling when the pointer rests between two cards.
export const underPointer: CollisionDetection = ({ active, droppableContainers, droppableRects, pointerCoordinates }) => {
  if (!pointerCoordinates) return [];
  const hits = droppableContainers.filter((container) => {
    const rect = droppableRects.get(container.id);
    return rect !== undefined && contains(rect, pointerCoordinates) && showsAt(container.node.current, pointerCoordinates);
  });
  const item = hits.find((container) => !isLane(container) && container.id !== active.id);
  if (item) return [{ id: item.id, data: { side: sideAt(droppableRects.get(item.id)!, pointerCoordinates) } }];
  const lane = hits.find(isLane);
  if (!lane) return [];
  const inside = droppableContainers.find((container) => !isLane(container) && lane.node.current?.contains(container.node.current));
  return [{ id: (inside ?? lane).id, data: { lane: String(lane.id).slice(lanePrefix.length) } }];
};

// targetOf reads a drag event's collision as a place in lanes.
function targetOf(lanes: V2Lane[], e: DragMoveEvent): DropTarget | null {
  const hit = e.collisions?.[0];
  if (!hit) return null;
  if (hit.data?.lane) return { lane: hit.data.lane as V2State };
  const id = String(hit.id);
  const lane = laneOf(lanes, id);
  return lane ? { lane, at: { neighbor: id, side: hit.data?.side as Side } } : null;
}

// useViewDrag is a view's drag. from the press until the gesture's answer
// the view shows held, the project as it stood when the drag began, so a
// poll moves nothing under the pointer. the gesture computes against that
// same project, whose lanes are whole whatever the filter leaves out. one
// target drives both the line that marks the drop and the write that makes
// it. a drop shows where it landed until the answer's fresh payload replaces
// it, and under a filter until that payload's own matches are in. a failed
// one lets the payload show through again, and the outcome path reloads it.
export function useViewDrag(name: ViewName, live: Shown, actions: V2Actions) {
  const [held, setHeld] = useState<Shown | null>(null);
  const [settling, setSettling] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const snapshot = useRef<Shown | null>(null);
  const latest = useRef<DropTarget | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const aim = (next: DropTarget | null) => {
    if (sameTarget(latest.current, next)) return;
    latest.current = next;
    setTarget(next);
  };

  useEffect(() => {
    if (!settling || active || !live.answered) return;
    setHeld(null);
    setSettling(false);
  }, [settling, active, live.answered]);

  const onDragStart = (e: DragStartEvent) => {
    // If Escape restores the layout before release, the original link can
    // be under the pointer again. Let the card or row take the release so
    // the browser doesn't follow the link as a click.
    const press = e.activatorEvent;
    if (press instanceof PointerEvent && press.target instanceof Element) {
      press.target.closest(".v2-card, .queue-row")?.setPointerCapture(press.pointerId);
    }
    // a drag begun before the last one settled still shows what it showed.
    // the items and the fields stay, and the project is the write's fresh one,
    // whose order and hashes the next drop is checked against.
    const from = live.answered || !held ? live : { ...held, project: live.project };
    snapshot.current = from;
    setHeld(from);
    setActive(String(e.active.id));
  };

  // a move is reported for every step of the pointer and of a scroll under
  // it, so the side follows it across the middle of one item.
  const onDragMove = (e: DragMoveEvent) => {
    if (snapshot.current) aim(targetOf(snapshot.current.project[name], e));
  };

  const finish = () => {
    const ended = { snap: snapshot.current, drop: latest.current };
    snapshot.current = null;
    setActive(null);
    aim(null);
    return ended;
  };

  const onDragEnd = async (e: DragEndEvent) => {
    const { snap, drop } = finish();
    setSettling(false);
    const slug = String(e.active.id);
    const origin = snap && laneOf(snap.project[name], slug);
    const gesture = origin && drop ? gestureFor(origin, drop) : undefined;
    if (!snap || !drop || !gesture || gesture.kind === "none") {
      setHeld(null);
      return;
    }
    const project = snap.project;
    setHeld({ ...snap, project: { ...project, [name]: afterDrop(project[name], slug, drop) } });
    const hash = itemOf(project.items, slug)?.hash ?? "";
    const guarded = (at: Neighbor) => ({ ...at, expectedVersion: project.order.version ?? "" });
    let outcome: V2Outcome;
    try {
      outcome =
        gesture.kind === "state"
          ? await actions.api.setState(slug, gesture.state, hash, gesture.at && guarded(gesture.at))
          : await actions.api.place(slug, hash, guarded(gesture.at));
    } catch (err) {
      // a rejected fetch has no answer: the move may have been made or
      // not. it is a fault, so the view reloads, and it is never resent.
      const why = err instanceof Error ? err.message : String(err);
      outcome = { kind: "fault", message: `no answer to the move (${why}), so whether it was made is not known; check before moving it again` };
    }
    actions.apply(outcome);
    setSettling(true);
  };

  const onDragCancel = () => {
    finish();
    setHeld(null);
  };

  // settle shows a project until the filter has answered for it.
  const settle = (shown: Shown) => {
    setHeld(shown);
    setSettling(true);
  };

  return {
    shown: held ?? live,
    settle,
    active,
    at: target?.at,
    dndProps: { sensors, collisionDetection: underPointer, onDragStart, onDragMove, onDragEnd, onDragCancel },
  };
}

// useLaneDrop makes a lane a drop target: its header, the space around its
// items, and all of it when it is empty.
export function useLaneDrop(state: V2State) {
  return useDroppable({ id: `${lanePrefix}${state}` }).setNodeRef;
}

// useDragItem is one card or row, dragged by its own node and dropped
// against by the same one. it takes none of dnd-kit's button role, since
// only a pointer drags it and it holds links and controls of its own.
export function useDragItem(slug: string, disabled = false) {
  const { listeners, setNodeRef: setDragRef, isDragging } = useDraggable({ id: slug, disabled });
  const { setNodeRef: setDropRef } = useDroppable({ id: slug });
  const ref = useCallback(
    (node: HTMLElement | null) => {
      setDragRef(node);
      setDropRef(node);
    },
    [setDragRef, setDropRef],
  );
  return { ref, listeners, style: { opacity: isDragging ? 0.35 : undefined } };
}
