import { describe, expect, it } from "vitest";
import type { V2ItemSummary, V2View } from "./api";
import { anchorAt, dropInto, gestureFor, insertAt, isPositional, moveWithin, sortLane } from "./v2drag";

function summary(over: Partial<V2ItemSummary> = {}): V2ItemSummary {
  return {
    title: "t",
    state: "building",
    hash: "h",
    tags: [],
    includes: [],
    requires: [],
    blockedOn: [],
    checklist: { open: 0, total: 0 },
    needs: [],
    flags: [],
    ...over,
  };
}

const need = { item: "x", request: "look", acceptance: false };

describe("isPositional", () => {
  it("is Horizon and Pending only", () => {
    expect(isPositional("horizon")).toBe(true);
    expect(isPositional("pending")).toBe(true);
    expect(isPositional("inbox")).toBe(false);
    expect(isPositional("building")).toBe(false);
    expect(isPositional("evaluating")).toBe(false);
  });
});

describe("anchorAt", () => {
  it("anchors after the slug above", () => {
    expect(anchorAt(["a", "x", "b"], "x")).toEqual({ after: "a" });
    expect(anchorAt(["a", "b", "x"], "x")).toEqual({ after: "b" });
  });

  it("anchors before the slug below at the top of the lane", () => {
    expect(anchorAt(["x", "a", "b"], "x")).toEqual({ before: "a" });
  });

  it("is the end of the file alone in its lane", () => {
    expect(anchorAt(["x"], "x")).toEqual({});
  });
});

describe("moveWithin", () => {
  it("moves down past the slug dropped on", () => {
    expect(moveWithin(["a", "b", "c"], "a", "b")).toEqual(["b", "a", "c"]);
    expect(moveWithin(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
  });

  it("moves up before the slug dropped on", () => {
    expect(moveWithin(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
  });

  it("leaves the lane alone dropped on itself or on a stranger", () => {
    const lane = ["a", "b"];
    expect(moveWithin(lane, "a", "a")).toBe(lane);
    expect(moveWithin(lane, "a", "z")).toBe(lane);
  });
});

describe("insertAt", () => {
  it("takes the slug out first and clamps the index", () => {
    expect(insertAt(["a", "x", "b"], "x", 0)).toEqual(["x", "a", "b"]);
    expect(insertAt(["a", "b"], "x", 9)).toEqual(["a", "b", "x"]);
    expect(insertAt(["a", "b"], "x", -1)).toEqual(["x", "a", "b"]);
  });
});

describe("sortLane", () => {
  const items = {
    old: summary({ since: "2026-01-01", created: "2026-01-01" }),
    mid: summary({ since: "2026-06-01", created: "2026-02-01" }),
    undated: summary({}),
    needy: summary({ since: "2025-01-01", needs: [need] }),
    moved: summary({ since: "2020-01-01", created: "2026-03-01" }),
  };

  it("puts what needs you first in Building, then the newest, undated last", () => {
    expect(sortLane("building", ["undated", "old", "mid", "needy"], items)).toEqual(["needy", "mid", "old", "undated"]);
  });

  it("dates the dropped item today, as the state change will", () => {
    expect(sortLane("evaluating", ["old", "moved", "needy"], items, { slug: "moved", today: "2026-11-30" })).toEqual([
      "needy",
      "moved",
      "old",
    ]);
  });

  it("runs the Inbox by created, oldest first", () => {
    expect(sortLane("inbox", ["moved", "mid", "old", "undated"], items)).toEqual(["old", "mid", "moved", "undated"]);
  });

  it("breaks a tie on the slug", () => {
    const tied = { b: summary({ since: "2026-01-01" }), a: summary({ since: "2026-01-01" }) };
    expect(sortLane("building", ["b", "a"], tied)).toEqual(["a", "b"]);
  });

  it("leaves a positional lane in list order", () => {
    const lane = ["mid", "old"];
    expect(sortLane("pending", lane, items)).toBe(lane);
  });
});

describe("dropInto", () => {
  const view: V2View = {
    version: "v",
    lanes: [
      { state: "inbox", items: ["new"] },
      { state: "horizon", items: ["h1", "h2"] },
      { state: "pending", items: [] },
      { state: "building", items: ["b1"] },
      { state: "evaluating", items: [] },
    ],
  };
  const items = {
    new: summary({ state: "inbox" }),
    h1: summary({ state: "horizon" }),
    h2: summary({ state: "horizon" }),
    b1: summary({ since: "2026-11-01" }),
  };
  const lanes = (v: V2View) => Object.fromEntries(v.lanes.map((l) => [l.state, l.items]));

  it("opens a slot at the hovered index in a positional lane", () => {
    expect(lanes(dropInto(view, "new", "horizon", 1, items, "2026-11-30"))).toMatchObject({
      inbox: [],
      horizon: ["h1", "new", "h2"],
    });
  });

  it("shows a sorted lane where its sort puts the card, whatever the index", () => {
    expect(lanes(dropInto(view, "h2", "building", 1, items, "2026-11-30"))).toMatchObject({
      horizon: ["h1"],
      building: ["h2", "b1"],
    });
  });

  it("leaves a sorted lane alone when the card is already in it", () => {
    const next = dropInto(view, "b1", "building", 0, items, "2026-11-30");
    expect(lanes(next).building).toEqual(["b1"]);
  });
});

describe("gestureFor", () => {
  it("re-ranks within Horizon or Pending, anchored on a neighbor", () => {
    expect(gestureFor("pending", ["a", "b", "c"], "pending", ["b", "a", "c"], "a")).toEqual({
      kind: "place",
      anchor: { after: "b" },
    });
    expect(gestureFor("horizon", ["a", "b", "c"], "horizon", ["c", "a", "b"], "c")).toEqual({
      kind: "place",
      anchor: { before: "a" },
    });
  });

  it("does nothing when the order did not change", () => {
    expect(gestureFor("pending", ["a", "b"], "pending", ["a", "b"], "a")).toEqual({ kind: "none" });
  });

  it("does nothing within a sorted lane", () => {
    expect(gestureFor("building", ["a", "b"], "building", ["b", "a"], "a")).toEqual({ kind: "none" });
    expect(gestureFor("inbox", ["a", "b"], "inbox", ["b", "a"], "a")).toEqual({ kind: "none" });
  });

  it("places a card dragged out of the Inbox at its drop position", () => {
    expect(gestureFor("inbox", ["x"], "horizon", ["h1", "x", "h2"], "x")).toEqual({
      kind: "state",
      state: "horizon",
      place: { after: "h1" },
    });
  });

  it("places into an empty positional lane at the end", () => {
    expect(gestureFor("inbox", ["x"], "pending", ["x"], "x")).toEqual({ kind: "state", state: "pending", place: {} });
  });

  it("places with no position into Building or Evaluating", () => {
    expect(gestureFor("pending", ["x"], "building", ["b", "x"], "x")).toEqual({ kind: "state", state: "building", place: {} });
  });

  it("never places a move into the Inbox", () => {
    expect(gestureFor("horizon", ["x"], "inbox", ["a", "x"], "x")).toEqual({ kind: "state", state: "inbox" });
  });
});
