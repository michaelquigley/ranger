import { describe, expect, it } from "vitest";
import type { V2Item } from "./api";
import { baselineOf, declaredList, draftOf, editsOf, isDirty, itemOnly, listOf, withEntry } from "./editor";

function item(over: Partial<V2Item> = {}, summary: Partial<V2Item["summary"]> = {}): V2Item {
  return {
    content: "---\ntitle: t\nstate: inbox\n---\r\nbody line\r\n",
    hash: "h0",
    summary: {
      title: "t",
      state: "inbox",
      hash: "h0",
      tags: [],
      includes: [],
      requires: [],
      blockedOn: [],
      checklist: { open: 0, total: 0 },
      needs: [],
      flags: [],
      ...summary,
    },
    linksOut: [],
    linksIn: [],
    stages: {},
    files: [],
    hasDesign: false,
    fieldDiagnostics: [],
    suggestions: {},
    ...over,
  } as V2Item;
}

describe("baselineOf", () => {
  it("reads the form's values and the hash from one response", () => {
    const base = baselineOf(item({ subsystems: ["cli"], milestone: "v1" }, { kind: "story", tags: ["spike"] }));
    expect(base).toMatchObject({ hash: "h0", title: "t", kind: "story", tags: ["spike"], subsystems: ["cli"], milestone: "v1" });
    expect(base.body).toBe("body line\r\n");
  });

  it("opens absent and empty fields as unset", () => {
    const base = baselineOf(item());
    expect(base).toMatchObject({ kind: "", tags: [], subsystems: [], milestone: "" });
  });
});

describe("editsOf", () => {
  it("sends nothing for an untouched draft", () => {
    const base = baselineOf(item());
    expect(editsOf(base, draftOf(base))).toEqual({});
    expect(isDirty(base, draftOf(base))).toBe(false);
  });

  it("sends only the fields that changed, leaving the body and its line endings alone", () => {
    const base = baselineOf(item({ subsystems: ["cli"] }));
    const draft = { ...draftOf(base), kind: "story", milestone: " v0.1.x " };
    expect(editsOf(base, draft)).toEqual({ kind: "story", milestone: "v0.1.x" });
  });

  it("counts text waiting in a list's entry box", () => {
    const base = baselineOf(item({ subsystems: ["cli"] }));
    const draft = { ...draftOf(base), subsystems: ["cli", "ui"], subsystemText: " daemon " };
    expect(listOf(draft, "subsystems")).toEqual(["cli", "ui", "daemon"]);
    expect(editsOf(base, draft)).toEqual({ subsystems: ["cli", "ui", "daemon"] });
  });

  it("ignores blank or repeated waiting text", () => {
    const base = baselineOf(item({}, { tags: ["spike"] }));
    expect(editsOf(base, { ...draftOf(base), tagText: "  " })).toEqual({});
    expect(editsOf(base, { ...draftOf(base), tagText: "spike" })).toEqual({});
  });

  it("sends an empty list or empty string to clear a field", () => {
    const base = baselineOf(item({ milestone: "v1" }, { kind: "epic", tags: ["spike"] }));
    const draft = { ...draftOf(base), kind: "", tags: [], milestone: "" };
    expect(editsOf(base, draft)).toEqual({ kind: "", tags: [], milestone: "" });
  });

  it("never sends a malformed field", () => {
    const base = baselineOf(
      item({ fieldDiagnostics: [{ field: "kind", source: "kind: task", message: "unrecognized kind" }] }),
    );
    const draft = { ...draftOf(base), kind: "story", title: "new" };
    expect(editsOf(base, draft)).toEqual({ title: "new" });
  });

  it("leaves an untouched milestone with surrounding spaces alone", () => {
    const base = baselineOf(
      item({ content: '---\ntitle: t\nstate: inbox\nmilestone: " v1 "\n---\nbody\n', milestone: " v1 " }),
    );
    expect(isDirty(base, draftOf(base))).toBe(false);
    expect(editsOf(base, { ...draftOf(base), body: "edited\n" })).toEqual({ body: "edited\n" });
  });

  it("sends an edited body", () => {
    const base = baselineOf(item());
    expect(editsOf(base, { ...draftOf(base), body: "body line\n" })).toEqual({ body: "body line\n" });
  });
});

describe("withEntry", () => {
  it("trims and skips blanks and repeats", () => {
    expect(withEntry(["a"], " b ")).toEqual(["a", "b"]);
    expect(withEntry(["a"], "a")).toEqual(["a"]);
    expect(withEntry(["a"], " ")).toEqual(["a"]);
  });
});

describe("item only", () => {
  it("marks a value missing from a declared list", () => {
    const suggestions = { subsystems: ["cli", "ui"] };
    expect(itemOnly("daemon", declaredList(suggestions, "subsystems"))).toBe(true);
    expect(itemOnly("cli", declaredList(suggestions, "subsystems"))).toBe(false);
  });

  it("marks every value of a declared empty list and none of an undeclared one", () => {
    const suggestions = { tags: [] };
    expect(itemOnly("spike", declaredList(suggestions, "tags"))).toBe(true);
    expect(itemOnly("daemon", declaredList(suggestions, "subsystems"))).toBe(false);
  });

  it("marks nothing when the vocabulary failed to load", () => {
    expect(itemOnly("spike", declaredList({ error: "metadata.yaml: bad" }, "tags"))).toBe(false);
  });

  it("never marks an unset milestone", () => {
    expect(itemOnly("", declaredList({ milestones: [] }, "milestone"))).toBe(false);
  });
});
