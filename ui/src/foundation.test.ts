import { describe, expect, it } from "vitest";
import type { V2SavedFilters } from "./api";
import { choose, columnOn, describes, detached, lineOf, opening, retyped, whole, type Foundation, type Working } from "./foundation";

const direction = "tag:epic OR tag:strategic";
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
    expect(whole(on("a", "tag:epic -tag:spike"))).toBe("tag:epic -tag:spike a");
  });

  it("never lets an unfinished term widen the foundation", () => {
    // each of these is refused by the server as it stands, at a column the
    // operator can see.
    expect(whole(on("OR b"))).toBe(`(${direction}) (OR b)`);
    expect(whole(on("a OR"))).toBe(`(${direction}) a OR`);
    expect(whole(on("a) OR (b"))).toBe(`(${direction}) a) OR (b`);
    expect(whole(on("(a OR b"))).toBe(`(${direction}) (a OR b`);
  });

  it("leaves the listed fields last, once", () => {
    expect(whole(on("", "| tags"))).toBe("| tags");
    expect(whole(on("a OR b", "| tags"))).toBe("a OR b | tags");
    expect(whole(on("subsystem:ui", `${direction} | tags`))).toBe(`(${direction}) subsystem:ui | tags`);
  });
});

describe("the line", () => {
  const working = (rest: string, expression: string): Working => ({ text: whole(on(rest, expression)), foundation: on(rest, expression) });

  it("holds the added terms and the fields, with room to type ahead of them", () => {
    expect(lineOf({ text: "a | b" })).toBe("a | b");
    expect(lineOf(working("a", direction))).toBe("a");
    expect(lineOf(working("", "| tags"))).toBe(" | tags");
    expect(lineOf(working("a", `${direction} | tags`))).toBe("a | tags");
  });

  it("keeps the foundation while only its terms change", () => {
    const from = working("", `${direction} | tags`);
    for (const [next, rest] of [["a | tags", "a"], ["a  | tags", "a "], ["a| tags", "a"], [" | tags", ""], [`tag:"x | tags`, `tag:"x`]]) {
      expect(retyped(from, next, 1)).toEqual({ to: working(rest, `${direction} | tags`), caret: 1 });
    }
  });

  it("becomes ordinary text when its fields are edited, the caret where it was", () => {
    const after = (from: Working, next: string, caret: number) => {
      const { to, caret: at } = retyped(from, next, caret);
      expect(to.foundation).toBeUndefined();
      return `${to.text.slice(0, at)}^${to.text.slice(at)}`;
    };
    expect(after(working("", "| tags"), " | tagsx", 8)).toBe("| tagsx^");
    expect(after(working("a", "| tags"), "a | t", 5)).toBe("a | t^");
    expect(after(working("a", `${direction} | tags`), "a | xtags", 5)).toBe(`(${direction}) a | x^tags`);
    expect(after(working("", `${direction} | tags`), " | tags p", 9)).toBe(`${direction} | tags p^`);
    expect(after(working("a", "tag:epic"), "a | tags", 8)).toBe("tag:epic a | tags^");
  });

  it("places a diagnostic where the operator sees it", () => {
    const at = (rest: string, expression: string, mark: string) => {
      const from = working(rest, expression);
      const column = [...from.text.slice(0, from.text.indexOf(mark))].length + 1;
      return [...lineOf(from)].slice(columnOn(from, column) - 1).join("");
    };
    for (const rest of ["é kin:x", "a OR kin:x"]) {
      expect(at(rest, "tag:é OR b", "kin")).toBe("kin:x");
      expect(at(rest, "tag:é OR b | tags", "kin")).toBe("kin:x | tags");
      expect(at(rest, "tag:é OR b | tags gone", "gone")).toBe("gone");
      expect(at(rest, "| tags gone", "kin")).toBe("kin:x | tags gone");
    }
    expect(at("", "tag:é | tags gone", "gone")).toBe("gone");
    expect(columnOn(working("", "tag:a kin:b"), 7)).toBe(7);
  });
});

describe("detached", () => {
  it("is the edited copy with what narrowed it, neither widening the other", () => {
    expect(detached(on("", "tag:epic"), "tag:story")).toEqual({ text: "tag:story", shift: 0 });
    expect(detached(on("a", "tag:epic"), "tag:story")).toEqual({ text: "tag:story a", shift: 0 });
    expect(detached(on("a OR b", "tag:epic"), "tag:story")).toEqual({ text: "tag:story (a OR b)", shift: 0 });
    expect(detached(on("a"), "tag:epic OR tag:s")).toEqual({ text: "(tag:epic OR tag:s) a", shift: 1 });
    expect(detached(on("a"), "tag:epic OR ")).toEqual({ text: "(tag:epic OR ) a", shift: 1 });
  });

  it("leaves the added terms alone when the copy is emptied", () => {
    expect(detached(on("a OR b"), " ")).toEqual({ text: "a OR b", shift: 0 });
  });

  it("keeps the fields", () => {
    expect(detached(on("a", `${direction} | tags`), "tag:epic")).toEqual({ text: "(tag:epic) a | tags", shift: 1 });
    expect(detached(on("", "tag:epic | tags"), "tag:epi")).toEqual({ text: "tag:epi | tags", shift: 0 });
    expect(detached(on("", "tag:epic | tags"), "")).toEqual({ text: "| tags", shift: 0 });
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
    expect(describes(on("", "tag:epic"), "tag:epic", saved())).toBe(false);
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
