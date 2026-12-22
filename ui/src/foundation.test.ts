import { describe, expect, it } from "vitest";
import type { V2SavedFilters } from "./api";
import { before, choose, describes, detached, opening, whole, type Foundation } from "./foundation";

const direction = "kind:epic OR tag:strategic";
const on = (rest: string, expression = direction): Foundation => ({ name: "Direction", expression, rest });
const saved = (defaults: V2SavedFilters["defaults"] = {}): V2SavedFilters => ({
  entries: [
    { name: "Direction", expression: direction },
    { name: "Broken", expression: "kin:epic", error: { column: 1, message: "kin is not a field" } },
  ],
  defaults,
  version: "v",
});

describe("whole", () => {
  it("is the saved expression until something is added", () => {
    expect(whole(on(""))).toBe(direction);
    expect(whole(on("  "))).toBe(direction);
  });

  it("groups only a side that holds an OR", () => {
    expect(whole(on("subsystem:ui"))).toBe(`(${direction}) subsystem:ui`);
    expect(whole(on("a OR b"))).toBe(`(${direction}) (a OR b)`);
    expect(whole(on("a", "kind:epic -tag:spike"))).toBe("kind:epic -tag:spike a");
  });

  it("never lets an unfinished term widen the foundation", () => {
    // each of these is refused by the server as it stands, at a column the
    // operator can see.
    expect(whole(on("OR b"))).toBe(`(${direction}) (OR b)`);
    expect(whole(on("a OR"))).toBe(`(${direction}) a OR`);
    expect(whole(on("a) OR (b"))).toBe(`(${direction}) a) OR (b`);
    expect(whole(on("(a OR b"))).toBe(`(${direction}) (a OR b`);
  });

  it("counts the characters ahead of the added terms", () => {
    for (const rest of ["é kin:x", "a OR kin:x"]) {
      const text = whole(on(rest, "tag:é OR b"));
      expect([...text].slice(before(on(rest, "tag:é OR b"))).join("").startsWith(rest)).toBe(true);
    }
  });
});

describe("detached", () => {
  it("is the edited copy with what narrowed it, neither widening the other", () => {
    expect(detached(on("", "kind:epic"), "kind:story")).toEqual({ text: "kind:story", shift: 0 });
    expect(detached(on("a", "kind:epic"), "kind:story")).toEqual({ text: "kind:story a", shift: 0 });
    expect(detached(on("a OR b", "kind:epic"), "kind:story")).toEqual({ text: "kind:story (a OR b)", shift: 0 });
    expect(detached(on("a"), "kind:epic OR tag:s")).toEqual({ text: "(kind:epic OR tag:s) a", shift: 1 });
    expect(detached(on("a"), "kind:epic OR ")).toEqual({ text: "(kind:epic OR ) a", shift: 1 });
  });

  it("leaves the added terms alone when the copy is emptied", () => {
    expect(detached(on("a OR b"), " ")).toEqual({ text: "a OR b", shift: 0 });
  });
});

describe("describes", () => {
  it("holds while the name still stands for the filter in the address", () => {
    expect(describes(on("a"), `(${direction}) a`, saved())).toBe(true);
    expect(describes(on("a"), `(${direction}) a`)).toBe(true);
    expect(describes(undefined, direction, saved())).toBe(false);
    expect(describes(on("a"), "a", saved())).toBe(false);
  });

  it("lapses when the definition changes or goes", () => {
    expect(describes(on("", "kind:epic"), "kind:epic", saved())).toBe(false);
    expect(describes({ ...on(""), name: "Gone" }, direction, saved())).toBe(false);
  });
});

describe("opening", () => {
  it("opens on the view's own default, or everything", () => {
    expect(opening(saved({ roadmap: "Direction" }), "roadmap")).toEqual({ text: direction, foundation: on("") });
    expect(opening(saved({ roadmap: "Direction" }), "queue")).toEqual({ text: "" });
  });

  it("explains a default it cannot use", () => {
    expect(opening(saved({ queue: "Gone" }), "queue")).toMatchObject({ text: "", problem: expect.stringContaining("Gone") });
    expect(opening(saved({ queue: "Broken" }), "queue")).toMatchObject({ text: "", problem: expect.stringContaining("column 1: kin is not a field") });
  });

  it("chooses an unreadable filter as text", () => {
    expect(choose(saved().entries[1])).toEqual({ text: "kin:epic" });
  });
});
