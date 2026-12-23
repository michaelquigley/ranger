import { describe, expect, it } from "vitest";
import type { V2Item } from "./api";
import { baselineOf, draftOf, editsOf, isDirty, itemOnly, suggestionsFor, withEntry, withField, withoutField } from "./editor";

const vocabulary = {
  tags: ["spike", "story"],
  slots: [
    { name: "subsystem", many: true, values: ["ui", "cli"] },
    { name: "milestone", many: false, values: ["v0.1.x", "v0.2"] },
  ],
  problems: [],
};
const [tags, subsystem, milestone] = [0, 1, 2];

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
    slots: {},
    vocabulary,
    ...over,
  } as V2Item;
}

const shown = (of: V2Item) => {
  const base = baselineOf(of);
  return base.fields.filter((_, i) => draftOf(base).fields[i].shown).map((f) => f.name);
};

describe("the form as it opens", () => {
  it("reads its values and the hash from one response", () => {
    const base = baselineOf(item({ slots: { subsystem: ["cli"], milestone: ["v1"] } }, { tags: ["spike"] }));
    expect(base).toMatchObject({ hash: "h0", title: "t", body: "body line\r\n" });
    expect(base.fields.map((f) => [f.name, f.opened])).toEqual([
      ["tags", ["spike"]],
      ["subsystem", ["cli"]],
      ["milestone", ["v1"]],
    ]);
  });

  it("shows the fields with a value and leaves the rest to be added", () => {
    expect(shown(item())).toEqual([]);
    expect(shown(item({ slots: { milestone: ["v1"], subsystem: [] } }))).toEqual(["milestone"]);
    expect(shown(item({ slots: { milestone: [""] } }, { tags: ["a"] }))).toEqual(["tags"]);
  });

  it("shows a field that could not be read", () => {
    const fieldDiagnostics = [{ field: "subsystem", source: "subsystem: ui", message: "expected a list" }];
    expect(shown(item({ fieldDiagnostics }))).toEqual(["subsystem"]);
  });

  it("is not fooled by a slot named for something every object has", () => {
    const slots = [{ name: "constructor", many: false, values: [] }];
    expect(shown(item({ vocabulary: { slots, problems: [] } }))).toEqual([]);
  });
});

describe("editsOf", () => {
  const base = baselineOf(item({ slots: { subsystem: ["cli"], milestone: ["v1"] } }, { tags: ["spike"] }));
  const draft = draftOf(base);

  it("sends nothing for an untouched draft", () => {
    expect(editsOf(base, draft)).toEqual({});
    expect(isDirty(base, draft)).toBe(false);
  });

  it("sends only the fields that changed, each in its shape", () => {
    expect(editsOf(base, withField(draft, milestone, { text: " v0.1.x " }))).toEqual({ one: { milestone: "v0.1.x" } });
    expect(editsOf(base, withField(draft, tags, { list: ["spike", "ui"] }))).toEqual({ tags: ["spike", "ui"] });
    expect(editsOf(base, { ...draft, title: "u", body: "body line\n" })).toEqual({ title: "u", body: "body line\n" });
  });

  it("counts text waiting in a list's entry box, unless it is blank or repeated", () => {
    expect(editsOf(base, withField(draft, subsystem, { list: ["cli", "ui"], text: " daemon " }))).toEqual({
      many: { subsystem: ["cli", "ui", "daemon"] },
    });
    for (const text of ["  ", "cli"]) expect(editsOf(base, withField(draft, subsystem, { text }))).toEqual({});
  });

  it("clears a removed field in the shape it had", () => {
    const cleared = [tags, subsystem, milestone].reduce(withoutField, draft);
    expect(editsOf(base, cleared)).toEqual({ tags: [], many: { subsystem: [] }, one: { milestone: "" } });
  });

  it("says nothing about a field added and left empty", () => {
    const bare = baselineOf(item({ slots: { milestone: [""] } }));
    const added = [subsystem, milestone].reduce((d, i) => withField(d, i, { shown: true }), draftOf(bare));
    expect(editsOf(bare, added)).toEqual({});
  });

  it("never sends a malformed field", () => {
    const fieldDiagnostics = [{ field: "milestone", source: "milestone: [v1]", message: "expected one string" }];
    const malformed = baselineOf(item({ fieldDiagnostics }));
    expect(editsOf(malformed, { ...withField(draftOf(malformed), milestone, { text: "v2" }), title: "new" })).toEqual({ title: "new" });
  });

  it("leaves an untouched value with surrounding spaces alone", () => {
    const spaced = baselineOf(item({ slots: { milestone: [" v1 "] } }));
    expect(isDirty(spaced, draftOf(spaced))).toBe(false);
  });
});

describe("withEntry", () => {
  it("trims and skips blanks and repeats", () => {
    expect(withEntry(["a"], " b ")).toEqual(["a", "b"]);
    expect(withEntry(["a"], "a")).toEqual(["a"]);
    expect(withEntry(["a"], " ")).toEqual(["a"]);
  });
});

describe("suggestions", () => {
  it("offers what the field does not hold, narrowed by what is typed", () => {
    const base = baselineOf(item({ slots: { subsystem: ["cli"], milestone: ["v0.2"] } }));
    const offered = (i: number, typed: string) => suggestionsFor(base.fields[i], draftOf(base).fields[i], typed);
    expect(offered(tags, "")).toEqual(["spike", "story"]);
    expect(offered(tags, " ST")).toEqual(["story"]);
    expect(offered(subsystem, "")).toEqual(["ui"]);
    expect(offered(milestone, "")).toEqual(["v0.1.x"]);
  });

  it("marks a value missing from a declared list, and none when nothing is suggested", () => {
    expect(itemOnly("daemon", ["cli", "ui"])).toBe(true);
    expect(itemOnly("cli", ["cli", "ui"])).toBe(false);
    expect(itemOnly("spike", [])).toBe(false);
    expect(itemOnly("spike", undefined)).toBe(false);
    expect(itemOnly("", ["cli"])).toBe(false);
  });
});
