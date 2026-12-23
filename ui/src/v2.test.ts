import { describe, expect, it } from "vitest";
import type { V2Item, V2ItemSummary } from "./api";
import {
  checkedText,
  checklistText,
  deleteWarning,
  docFile,
  flagGroups,
  flagText,
  gitMarks,
  itemOf,
  itemTextPaths,
  needText,
  progressText,
  stageFact,
  stageRows,
  verdictText,
} from "./v2";

function summary(over: Partial<V2ItemSummary> = {}): V2ItemSummary {
  return {
    title: "t",
    state: "building",
    hash: "h",
    tags: [],
    slots: {},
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
    tasks: [],
    fieldDiagnostics: [],
    vocabulary: { slots: [], problems: [] },
    ...over,
  };
}

describe("progressText", () => {
  it("says where a plan stands", () => {
    expect(progressText({ position: "plan-in-review" })).toBe("plan in review");
    expect(progressText({ position: "planned" })).toBe("planned");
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

  it("is undefined without a plan", () => {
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
    expect(verdictText({ position: "no-stages" })).toBeUndefined();
  });
});

describe("checklistText", () => {
  it("counts the prompt's boxes", () => {
    expect(checklistText(summary({ checklist: { open: 2, total: 4 } }))).toBe("2 open of 4");
    expect(checkedText(summary({ checklist: { open: 1, total: 4 } }))).toBe("3 of 4 checked");
  });

  it("says nothing without a checklist", () => {
    expect(checklistText(summary())).toBeUndefined();
    expect(checkedText(summary())).toBeUndefined();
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
    expect(flagText({ kind: "missing-link", item: "a", target: "gone" })).toBe("links to gone, which is not there");
    expect(flagText({ kind: "missing-order-item", line: 3, target: "gone" })).toBe(
      ".ranger/order.yaml line 3 names gone, which is not there",
    );
    expect(flagText({ kind: "malformed", item: "a", diagnostic: "tags: expected a list" })).toBe("tags: expected a list");
    expect(flagText({ kind: "unlisted-stage", item: "a", target: "extra" })).toBe("stages/extra.md is not in the plan");
  });
});

describe("flagGroups", () => {
  it("folds flags of one kind into one mark with every reason", () => {
    const groups = flagGroups([
      { kind: "missing-link", item: "a", target: "x" },
      { kind: "still-building", item: "a" },
      { kind: "missing-link", item: "a", target: "y" },
    ]);
    expect(groups.map((g) => g.kind)).toEqual(["missing-link", "still-building"]);
    expect(groups[0].reasons).toEqual(["links to x, which is not there", "links to y, which is not there"]);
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

describe("stageFact", () => {
  it("says what the stage's file records", () => {
    const row = (stage?: object) => stageFact({ name: "s", listed: true, stage: stage && { needs: [], ...stage } });
    expect(row()).toBe("no file");
    expect(row({})).toBe("planned");
    expect(row({ status: "started" })).toBe("started");
    expect(row({ status: "built" })).toBe("built, waiting for acceptance");
    expect(row({ status: "built", accepted: "2026-12-22" })).toBe("accepted 2026-12-22");
    expect(row({ error: "bad yaml" })).toBe("cannot be read");
  });
});

describe("docFile", () => {
  it("names the file a document is read from", () => {
    expect(docFile({ tab: "overview" })).toBeUndefined();
    expect(docFile({ tab: "plan" })).toBe("plan.md");
    expect(docFile({ tab: "plan", stage: "a" })).toBe("stages/a.md");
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

describe("deleteWarning", () => {
  it("counts the files and names the risk", () => {
    expect(deleteWarning("x", 1, undefined)).toBe(
      "delete x? this removes its directory, 1 file, and any line the order file holds for it. anything in it that is not committed has no git history to recover it from.",
    );
  });

  it("says what git reports when the item is uncommitted", () => {
    expect(deleteWarning("x", 4, { new: true, staged: false, unstaged: true })).toBe(
      "delete x? this removes its directory, 4 files, and any line the order file holds for it. it has uncommitted changes (new, unstaged), and git has no history to recover them from.",
    );
  });
});
