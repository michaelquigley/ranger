import { describe, expect, it } from "vitest";
import type { V2Lane } from "./api";
import { afterDrop, contains, gestureFor, laneOf, sameTarget, sideAt } from "./v2drag";

const box = { top: 100, bottom: 140, left: 10, right: 210 };

describe("contains", () => {
  it("gives the line between two rows to one of them", () => {
    const below = { ...box, top: 140, bottom: 180 };
    expect(contains(box, { x: 50, y: 140 })).toBe(false);
    expect(contains(below, { x: 50, y: 140 })).toBe(true);
    expect(contains(box, { x: 9, y: 120 })).toBe(false);
  });
});

describe("sideAt", () => {
  it("is before on the upper half and after on the lower", () => {
    expect(sideAt(box, { x: 50, y: 100 })).toBe("before");
    expect(sideAt(box, { x: 50, y: 119 })).toBe("before");
    expect(sideAt(box, { x: 50, y: 120 })).toBe("after");
    expect(sideAt(box, { x: 50, y: 139 })).toBe("after");
  });
});

describe("sameTarget", () => {
  it("tells the two sides of one item apart, and an item from its lane", () => {
    const before = { lane: "pending", at: { neighbor: "a", side: "before" } } as const;
    expect(sameTarget(before, { ...before })).toBe(true);
    expect(sameTarget(before, { lane: "pending", at: { neighbor: "a", side: "after" } })).toBe(false);
    expect(sameTarget(before, { lane: "pending" })).toBe(false);
    expect(sameTarget(before, null)).toBe(false);
    expect(sameTarget(null, null)).toBe(true);
  });
});

describe("gestureFor", () => {
  const at = { neighbor: "a", side: "after" } as const;

  it("places within any lane, the inbox and the dated ones included", () => {
    for (const lane of ["inbox", "horizon", "pending", "building", "evaluating"] as const) {
      expect(gestureFor(lane, { lane, at })).toEqual({ kind: "place", at });
    }
  });

  it("changes state and places against an item in another lane", () => {
    expect(gestureFor("inbox", { lane: "building", at })).toEqual({ kind: "state", state: "building", at });
    expect(gestureFor("pending", { lane: "inbox", at })).toEqual({ kind: "state", state: "inbox", at });
  });

  it("changes only the state on another lane's header or background", () => {
    expect(gestureFor("inbox", { lane: "pending" })).toEqual({ kind: "state", state: "pending", at: undefined });
  });

  it("asks for nothing on the header or background it started in", () => {
    expect(gestureFor("pending", { lane: "pending" })).toEqual({ kind: "none" });
  });
});

describe("afterDrop", () => {
  const lanes: V2Lane[] = [
    { state: "horizon", items: ["h"] },
    { state: "pending", items: ["a", "b", "c"] },
    { state: "building", items: [] },
  ];
  const pending = (next: V2Lane[]) => next[1].items;

  it("lands on the side of the neighbor, within a lane and across", () => {
    expect(pending(afterDrop(lanes, "c", { lane: "pending", at: { neighbor: "b", side: "before" } }))).toEqual(["a", "c", "b"]);
    expect(pending(afterDrop(lanes, "c", { lane: "pending", at: { neighbor: "a", side: "after" } }))).toEqual(["a", "c", "b"]);
    expect(pending(afterDrop(lanes, "a", { lane: "pending", at: { neighbor: "c", side: "after" } }))).toEqual(["b", "c", "a"]);
    const crossed = afterDrop(lanes, "h", { lane: "pending", at: { neighbor: "a", side: "before" } });
    expect(crossed.map((l) => l.items)).toEqual([[], ["h", "a", "b", "c"], []]);
  });

  it("moves into a lane dropped on without a neighbor", () => {
    expect(afterDrop(lanes, "a", { lane: "building" }).map((l) => l.items)).toEqual([["h"], ["b", "c"], ["a"]]);
  });
});

describe("laneOf", () => {
  it("finds the lane that holds an item", () => {
    const lanes: V2Lane[] = [{ state: "horizon", items: ["h"] }, { state: "pending", items: ["p"] }];
    expect(laneOf(lanes, "p")).toBe("pending");
    expect(laneOf(lanes, "gone")).toBeUndefined();
  });
});
