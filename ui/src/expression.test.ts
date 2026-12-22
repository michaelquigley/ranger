import { describe, expect, it } from "vitest";
import type { V2Project } from "./api";
import { complete, completions, shownBy, tableLanes, tally, termFor, visible, withTerm, wordAt, wordsIn } from "./expression";

describe("wordsIn", () => {
  it("splits at spaces and parentheses outside quotes", () => {
    expect(wordsIn(`a (b OR -tag:"C++ (x) \\" y")c "open quote`).map((w) => w.text)).toEqual([
      "a", "(", "b", "OR", `-tag:"C++ (x) \\" y"`, ")", "c", `"open quote`,
    ]);
  });

  it("ends a word at a quote, as the server does, unless it is a field's value", () => {
    expect(wordsIn(`"alpha"OR beta`).map((w) => w.text)).toEqual([`"alpha"`, "OR", "beta"]);
    expect(wordsIn(`alpha OR"beta"`).map((w) => w.text)).toEqual(["alpha", "OR", `"beta"`]);
    expect(wordsIn(`-"x y" tag:"C++ & #review"`).map((w) => w.text)).toEqual([`-"x y"`, `tag:"C++ & #review"`]);
  });
});

describe("completing a word", () => {
  const terms = ["kind:epic", "kind:story", "subsystem:ui", `tag:"C++ & #review"`, "tag:guide", "has:tag", "no:tag"];

  it("offers what starts as the word does, then what holds it", () => {
    expect(completions(terms, "ki")).toEqual(["kind:epic", "kind:story"]);
    expect(completions(terms, "tag")).toEqual([`tag:"C++ & #review"`, "tag:guide", "has:tag", "no:tag"]);
    expect(completions(terms, "UI")).toEqual(["subsystem:ui", "tag:guide"]);
    expect(completions(terms, "tag:c+")).toEqual([`tag:"C++ & #review"`]);
    expect(completions(terms, `tag:"C++ &`)).toEqual([`tag:"C++ & #review"`]);
  });

  it("offers nothing for an empty word, an operator or a finished term", () => {
    for (const word of ["", "OR", "AND", "kind:epic", "zzz"]) expect(completions(terms, word)).toEqual([]);
  });

  it("finds the word at the caret, inside an open quote and after a -", () => {
    expect(wordAt("audio ki more", 8)).toEqual({ start: 6, end: 8, text: "ki" });
    expect(wordAt("audio -ki", 9)).toEqual({ start: 7, end: 9, text: "ki" });
    expect(wordAt(`tag:"C++ `, 9).text).toBe(`tag:"C++ `);
    expect(wordAt("(ki)", 3).text).toBe("ki");
    expect(wordAt("audio  more", 6).text).toBe("");
    expect(wordAt("(", 1).text).toBe("");
  });

  it("replaces only that word and leaves the caret after a space", () => {
    expect(complete("audio -ki", wordAt("audio -ki", 9), "kind:epic")).toEqual({ text: "audio -kind:epic ", caret: 17 });
    expect(complete("ki more", wordAt("ki more", 2), "kind:epic")).toEqual({ text: "kind:epic more", caret: 10 });
    expect(complete("(ki)", wordAt("(ki)", 3), "kind:epic")).toEqual({ text: "(kind:epic )", caret: 11 });
  });
});

describe("withTerm", () => {
  it("writes a value as the server does", () => {
    expect(termFor("tag", "spike")).toBe("tag:spike");
    expect(termFor("tag", "C++ & #review")).toBe(`tag:"C++ & #review"`);
    expect(termFor("tag", `a\\b "c"`)).toBe(`tag:"a\\\\b \\"c\\""`);
    expect(termFor("tag", "a\\b")).toBe("tag:a\\b");
  });

  it("appends, once", () => {
    expect(withTerm(" ", "kind:epic")).toBe("kind:epic");
    expect(withTerm("audio ", "kind:epic")).toBe("audio kind:epic");
    expect(withTerm("audio kind:epic", "kind:epic")).toBe("audio kind:epic");
    expect(withTerm(`"kind:epic"`, "kind:epic")).toBe(`"kind:epic" kind:epic`);
  });

  it("groups an OR that would otherwise take the term for itself", () => {
    expect(withTerm("alpha OR beta", "-tag:spike")).toBe("(alpha OR beta) -tag:spike");
    expect(withTerm("alpha OR tag:spike", "tag:spike")).toBe("(alpha OR tag:spike) tag:spike");
    expect(withTerm("(alpha OR beta) gamma", "tag:x")).toBe("(alpha OR beta) gamma tag:x");
    expect(withTerm(`"OR" alpha`, "tag:x")).toBe(`"OR" alpha tag:x`);
    expect(withTerm(`tag:"OR" alpha`, "tag:x")).toBe(`tag:"OR" alpha tag:x`);
  });

  it("finds an OR that touches a quote on either side", () => {
    expect(withTerm(`"alpha"OR beta`, "tag:spike")).toBe(`("alpha"OR beta) tag:spike`);
    expect(withTerm(`alpha OR"beta"`, "tag:spike")).toBe(`(alpha OR"beta") tag:spike`);
  });
});

describe("what a filter shows", () => {
  const lanes = [
    { state: "building" as const, items: [] },
    { state: "pending" as const, items: ["c", "a", "b"] },
    { state: "inbox" as const, items: ["d", "e"] },
  ];
  const project = (filter?: V2Project["filter"], queue = lanes) => ({ queue, filter }) as unknown as V2Project;

  it("shows everything for a blank expression, whatever the project carries", () => {
    const shown = shownBy(project({ expression: "x", matches: ["a"] }), "  ");
    expect(shown.answered).toBe(true);
    expect(visible(shown, lanes[1])).toEqual(["c", "a", "b"]);
    expect(tally(shown, 3, 3)).toBe("3");
    expect(tableLanes(shown).map((l) => l.state)).toEqual(["pending", "inbox"]);
  });

  it("keeps the lane's order and an Inbox that has captures", () => {
    const shown = shownBy(project({ expression: "x", matches: ["b", "c"] }), "x");
    expect(visible(shown, lanes[1])).toEqual(["c", "b"]);
    expect(tableLanes(shown).map((l) => l.state)).toEqual(["pending", "inbox"]);
    expect(tally(shown, 0, 2)).toBe("0 of 2");
    expect(tally(shown, 0, 0)).toBe("0");
    expect(tableLanes(shownBy(project({ expression: "x", matches: ["b"] }, lanes.slice(0, 2)), "x")).map((l) => l.state)).toEqual(["pending"]);
  });

  it("shows no items for another expression's answer, or an unreadable one", () => {
    for (const filter of [undefined, { expression: "y", matches: ["a"] }, { expression: "x", error: { column: 1, message: "no" } }]) {
      const shown = shownBy(project(filter), "x");
      expect(shown.answered).toBe(filter?.expression === "x");
      expect(visible(shown, lanes[1])).toEqual([]);
      expect(tally(shown, 0, 3)).toBe("– of 3");
    }
  });
});
