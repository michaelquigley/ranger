import { describe, expect, it } from "vitest";
import type { V2Item, V2ItemSummary } from "./api";
import {
  checklistText,
  deleteWarning,
  flagGroups,
  flagText,
  gitMarks,
  inView,
  inverseText,
  itemOf,
  itemTextPaths,
  needLines,
  needText,
  occupiedLanes,
  progressText,
  stageRows,
  verdictText,
} from "./v2";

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

function item(over: Partial<V2Item> = {}): V2Item {
  return {
    content: "",
    hash: "h",
    summary: summary(),
    linksOut: [],
    linksIn: [],
    hasDesign: false,
    stages: {},
    files: [],
    fieldDiagnostics: [],
    suggestions: {},
    ...over,
  };
}

describe("progressText", () => {
  it("says where a plan stands", () => {
    expect(progressText({ position: "no-design" })).toBe("no design yet");
    expect(progressText({ position: "designing" })).toBe("designing");
    expect(progressText({ position: "plan-in-review" })).toBe("plan in review");
    expect(progressText({ position: "ready-to-hand-off" })).toBe("ready to hand off");
    expect(progressText({ position: "no-stages" })).toBe("no stages listed");
    expect(progressText({ position: "complete" })).toBe("every stage accepted");
  });

  it("numbers the current stage and adds its status when posted", () => {
    expect(progressText({ position: "current-stage", stage: "s", number: 2, total: 5, status: "built" })).toBe(
      "stage 2 of 5, built",
    );
    expect(progressText({ position: "current-stage", stage: "s", number: 1, total: 1 })).toBe("stage 1 of 1");
  });

  it("is undefined outside Building", () => {
    expect(progressText(undefined)).toBeUndefined();
  });
});

describe("verdictText", () => {
  it("labels the verdict with its broker", () => {
    expect(verdictText({ position: "ready-to-hand-off", verdict: { broker: "mercurius", value: "ready_to_build s_1" } })).toBe(
      "mercurius: ready_to_build s_1",
    );
  });

  it("is blank until one is posted", () => {
    expect(verdictText({ position: "current-stage", verdict: { broker: "terminus", value: "" } })).toBeUndefined();
    expect(verdictText({ position: "no-design" })).toBeUndefined();
  });
});

describe("checklistText", () => {
  it("counts the prompt's boxes", () => {
    expect(checklistText(summary({ checklist: { open: 2, total: 4 } }))).toBe("2 open of 4");
  });

  it("says nothing without a checklist", () => {
    expect(checklistText(summary())).toBeUndefined();
  });
});

describe("gitMarks", () => {
  it("lists what git reports in a fixed order", () => {
    expect(gitMarks({ new: false, staged: true, unstaged: true })).toEqual(["staged", "unstaged"]);
    expect(gitMarks({ new: true, staged: false, unstaged: true })).toEqual(["new", "unstaged"]);
  });

  it("is empty for a clean file and for no answer", () => {
    expect(gitMarks({ new: false, staged: false, unstaged: false })).toEqual([]);
    expect(gitMarks(undefined)).toEqual([]);
  });
});

describe("needText", () => {
  it("shows the request or the waiting acceptance", () => {
    expect(needText({ item: "a", request: "audition", acceptance: false })).toBe("audition");
    expect(needText({ item: "a", stage: "s", acceptance: true })).toBe("built, waiting for acceptance");
  });
});

describe("flagText", () => {
  it("explains a flag from the fields its kind carries", () => {
    expect(flagText({ kind: "missing-link", item: "a", target: "gone", relation: "blocked_on" })).toBe(
      "blocked on gone, which is not there",
    );
    expect(flagText({ kind: "missing-view-item", view: "queue", line: 3, target: "gone" })).toBe(
      ".ranger/queue.yaml line 3 names gone, which is not there",
    );
    expect(flagText({ kind: "malformed", item: "a", diagnostic: "kind: not a kind" })).toBe("kind: not a kind");
    expect(flagText({ kind: "unlisted-stage", item: "a", target: "extra" })).toBe("stages/extra.md is not in the plan");
  });
});

describe("flagGroups", () => {
  it("folds flags of one kind into one mark with every reason", () => {
    const groups = flagGroups([
      { kind: "missing-link", item: "a", target: "x", relation: "body" },
      { kind: "in-neither-view", item: "a" },
      { kind: "missing-link", item: "a", target: "y", relation: "requires" },
    ]);
    expect(groups.map((g) => g.kind)).toEqual(["missing-link", "in-neither-view"]);
    expect(groups[0].reasons).toEqual(["links to x, which is not there", "requires y, which is not there"]);
  });
});

describe("stageRows", () => {
  it("lists the plan's stages in order, then unlisted files by name", () => {
    const rows = stageRows(
      item({
        plan: { stages: ["second", "first", "gone"] },
        stages: { first: { needs: [] }, second: { needs: [] }, zed: { needs: [] }, extra: { needs: [] } },
      }),
    );
    expect(rows.map((r) => [r.name, r.number, r.listed, r.stage !== undefined])).toEqual([
      ["second", 1, true, true],
      ["first", 2, true, true],
      ["gone", 3, true, false],
      ["extra", undefined, false, true],
      ["zed", undefined, false, true],
    ]);
  });

  it("does not mistake an inherited name for a stage file", () => {
    const rows = stageRows(item({ plan: { stages: ["constructor"] }, stages: {} }));
    expect(rows.map((r) => [r.name, r.stage])).toEqual([["constructor", undefined]]);
  });
});

describe("itemTextPaths", () => {
  it("reads the design, the plan and every stage file found", () => {
    const paths = itemTextPaths(
      item({ hasDesign: true, plan: { stages: ["a", "missing"] }, stages: { a: { needs: [] }, b: { needs: [] } } }),
    );
    expect(paths).toEqual(["design.md", "plan.md", "stages/a.md", "stages/b.md"]);
  });

  it("still reads a plan that cannot be parsed", () => {
    expect(itemTextPaths(item({ planError: "bad yaml" }))).toEqual(["plan.md"]);
  });

  it("reads nothing for a bare item", () => {
    expect(itemTextPaths(item())).toEqual([]);
  });
});

describe("inverseText", () => {
  it("reads each relation from the target's side", () => {
    expect(["includes", "requires", "blocked_on", "body"].map(inverseText)).toEqual([
      "included by",
      "required by",
      "blocks",
      "linked from",
    ]);
  });
});

describe("itemOf", () => {
  it("finds own keys only", () => {
    const items = { real: 1 };
    expect(itemOf(items, "real")).toBe(1);
    expect(itemOf(items, "constructor")).toBeUndefined();
    expect(itemOf(items, "toString")).toBeUndefined();
  });
});

describe("occupiedLanes", () => {
  it("keeps the view's order and leaves out empty lanes", () => {
    const lanes = occupiedLanes({
      lanes: [
        { state: "inbox", items: [] },
        { state: "building", items: ["b"] },
        { state: "pending", items: [] },
        { state: "evaluating", items: ["e"] },
        { state: "horizon", items: ["h"] },
      ],
    });
    expect(lanes.map((l) => l.state)).toEqual(["building", "evaluating", "horizon"]);
  });
});

describe("needLines", () => {
  it("keeps the payload's order and the Needs you surface's words", () => {
    expect(
      needLines([
        { item: "a", request: "choose a trial project", acceptance: false },
        { item: "a", stage: "show", request: "hands-on pass", acceptance: false },
        { item: "a", stage: "show", acceptance: true },
      ]),
    ).toEqual([
      { stage: undefined, text: "choose a trial project" },
      { stage: "show", text: "hands-on pass" },
      { stage: "show", text: "built, waiting for acceptance" },
    ]);
  });
});

describe("inView", () => {
  const view = { version: "v", lanes: [{ state: "inbox" as const, items: ["i"] }, { state: "pending" as const, items: ["p"] }] };

  it("reads membership from the view's lanes", () => {
    expect(inView(view, "p", "pending")).toBe(true);
    expect(inView(view, "q", "building")).toBe(false);
  });

  it("is unknown for an Inbox item and for an unreadable view", () => {
    expect(inView(view, "i", "inbox")).toBeUndefined();
    expect(inView({ lanes: [], error: "bad" }, "p", "pending")).toBeUndefined();
  });
});

describe("deleteWarning", () => {
  it("counts the files and names the risk", () => {
    expect(deleteWarning("x", 1, undefined)).toBe(
      "delete x? this removes its directory, 1 file, and any line the view files hold for it. anything in it that is not committed has no git history to recover it from.",
    );
  });

  it("says what git reports when the item is uncommitted", () => {
    expect(deleteWarning("x", 4, { new: true, staged: false, unstaged: true })).toBe(
      "delete x? this removes its directory, 4 files, and any line the view files hold for it. it has uncommitted changes (new, unstaged), and git has no history to recover them from.",
    );
  });
});
