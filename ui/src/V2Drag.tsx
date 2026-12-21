import { useRef, useState } from "react";
import {
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useSortable, verticalListSortingStrategy, type SortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { V2Outcome, V2Project, V2State, V2View } from "./api";
import { itemOf } from "./v2";
import { dropInto, gestureFor, isPositional, laneOf, moveWithin, today, type ViewName } from "./v2drag";
import type { V2Actions } from "./V2Shell";

// still is the sorting strategy of a lane that takes no position: nothing
// shifts to open a slot, because the lane's sort decides where a card
// goes and the dropped card already shows there.
const still: SortingStrategy = () => null;

// laneStrategy gives positional drop cues to Horizon and Pending only.
export function laneStrategy(state: V2State): SortingStrategy {
  return isPositional(state) ? verticalListSortingStrategy : still;
}

const lanePrefix = "lane:";

function targetLane(view: V2View, overId: string): V2State | undefined {
  if (overId.startsWith(lanePrefix)) return overId.slice(lanePrefix.length) as V2State;
  return laneOf(view, overId);
}

function laneItems(view: V2View, state: V2State): string[] {
  return view.lanes.find((l) => l.state === state)?.items ?? [];
}

function withLane(view: V2View, state: V2State, items: string[]): V2View {
  return { ...view, lanes: view.lanes.map((l) => (l.state === state ? { ...l, items } : l)) };
}

// hover moves the card into the lane under the pointer: at the hovered
// card's index in Horizon or Pending, where the sort puts it elsewhere.
function hover(view: V2View, data: V2Project, slug: string, overId: string): V2View {
  const dest = targetLane(view, overId);
  if (!dest || dest === laneOf(view, slug)) return view;
  const lane = laneItems(view, dest);
  const index = overId.startsWith(lanePrefix) ? lane.length : lane.indexOf(overId);
  return dropInto(view, slug, dest, index, data.items, today());
}

// useViewDrag is a view's drag, as v1's board drags: the view repaints
// optimistically while the pointer is down, the gesture computes against
// the project as it stood when the drag began, and the drop holds where
// it landed until the gesture's fresh payload replaces it. a failed drop
// lets the payload show through again, and the outcome path reloads it.
// while working is set, a poll still refreshes the payload underneath,
// but this view's lanes come from working, so nothing moves mid-drag.
export function useViewDrag(name: ViewName, data: V2Project, actions: V2Actions) {
  const [working, setWorking] = useState<V2View | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const snapshot = useRef<V2Project | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const onDragStart = (e: DragStartEvent) => {
    snapshot.current = data;
    setWorking(data[name]);
    setActive(String(e.active.id));
  };

  const onDragOver = (e: DragOverEvent) => {
    if (!e.over) return;
    const slug = String(e.active.id);
    const overId = String(e.over.id);
    setWorking((cur) => (cur ? hover(cur, data, slug, overId) : cur));
  };

  const onDragEnd = async (e: DragEndEvent) => {
    setActive(null);
    const snap = snapshot.current;
    snapshot.current = null;
    if (!snap || !working || !e.over) {
      setWorking(null);
      return;
    }
    const slug = String(e.active.id);
    const overId = String(e.over.id);
    // a drop can land in a lane the drag never hovered.
    const current = hover(working, data, slug, overId);
    const dest = laneOf(current, slug);
    const origin = laneOf(snap[name], slug);
    if (!dest || !origin) {
      setWorking(null);
      return;
    }
    let after = laneItems(current, dest);
    if (isPositional(dest) && !overId.startsWith(lanePrefix)) after = moveWithin(after, slug, overId);
    const gesture = gestureFor(origin, laneItems(snap[name], origin), dest, after, slug);
    if (gesture.kind === "none") {
      setWorking(null);
      return;
    }
    setWorking(withLane(current, dest, after));
    const version = snap[name].version ?? "";
    let outcome: V2Outcome;
    try {
      outcome =
        gesture.kind === "place"
          ? await actions.api.place(name, slug, gesture.anchor, version)
          : await actions.api.setState(
              slug,
              gesture.state,
              itemOf(snap.items, slug)?.hash ?? "",
              gesture.place ? { view: name, ...gesture.place, expectedVersion: version } : undefined,
            );
    } catch (err) {
      // a rejected fetch has no answer: the move may have been made or
      // not. it is a fault, so the view reloads, and it is never resent.
      const why = err instanceof Error ? err.message : String(err);
      outcome = { kind: "fault", message: `no answer to the move (${why}), so whether it was made is not known; check before moving it again` };
    }
    actions.apply(outcome);
    setWorking(null);
  };

  const onDragCancel = () => {
    snapshot.current = null;
    setActive(null);
    setWorking(null);
  };

  return {
    view: working ?? data[name],
    active,
    dndProps: { sensors, onDragStart, onDragOver, onDragEnd, onDragCancel },
  };
}

// useLaneDrop makes a lane a drop target, so an empty lane or the space
// below its last card takes a drop.
export function useLaneDrop(state: V2State) {
  return useDroppable({ id: `${lanePrefix}${state}` }).setNodeRef;
}

// useSortableItem is one card or row: its drag listeners and the
// transform that moves it while a positional lane opens a slot.
export function useSortableItem(slug: string) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: slug });
  return {
    ref: setNodeRef,
    props: { ...attributes, ...listeners },
    style: { transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.35 : undefined },
  };
}
