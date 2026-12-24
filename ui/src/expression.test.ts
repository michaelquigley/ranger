import { describe, expect, it } from "vitest";
import type { V2Project } from "./api";
import { choices, complete, completions, divide, shownBy, lanesFor, tally, termFor, matchingItems, withTerm, wordAt, wordsIn } from "./expression";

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

  it("divides at the first | outside quotes", () => {
    expect(divide("tag:epic|tags progress")).toEqual({ selection: "tag:epic", list: "|tags progress" });
    expect(divide(`tag:"a|b" "|" | tags`)).toEqual({ selection: `tag:"a|b" "|" `, list: "| tags" });
    expect(divide("tag:epic")).toEqual({ selection: "tag:epic", list: "" });
    expect(divide(`tag:"a | tags`)).toEqual({ selection: `tag:"a | tags`, list: "" });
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
    expect(wordAt("| tags", 1).text).toBe("");
    expect(wordAt("audio|ta", 8).text).toBe("ta");
  });

  it("replaces only that word and leaves the caret after a space", () => {
    expect(complete("audio -ki", wordAt("audio -ki", 9), "kind:epic")).toEqual({ text: "audio -kind:epic ", caret: 17 });
    expect(complete("ki more", wordAt("ki more", 2), "kind:epic")).toEqual({ text: "kind:epic more", caret: 10 });
    expect(complete("(ki)", wordAt("(ki)", 3), "kind:epic")).toEqual({ text: "(kind:epic )", caret: 11 });
  });

  it("keeps what is typed ahead of a list clear of it", () => {
    expect(complete("ki | tags", wordAt("ki | tags", 2), "kind:epic")).toEqual({ text: "kind:epic  | tags", caret: 10 });
    const open = `source:"re | tags`;
    expect(complete(open, wordAt(open, 10), `source:"review|rehearsal"`)).toEqual({ text: `source:"review|rehearsal"  | tags`, caret: 26 });
  });

  it("offers terms before the |, and fields not yet listed after it", () => {
    const fields = ["tags", "source", "progress"];
    expect(choices("epic | tags so", 4, terms, fields)).toBe(terms);
    expect(choices("epic | tags so", 14, terms, fields)).toEqual(["source", "progress"]);
    expect(choices("|", 0, terms, fields)).toBe(terms);
    expect(choices("|", 1, terms, fields)).toEqual(fields);
  });
});

describe("withTerm", () => {
  it("writes a value as the server does", () => {
    expect(termFor("tag", "spike")).toBe("tag:spike");
    expect(termFor("tag", "C++ & #review")).toBe(`tag:"C++ & #review"`);
    expect(termFor("tag", `a\\b "c"`)).toBe(`tag:"a\\\\b \\"c\\""`);
    expect(termFor("tag", "a\\b")).toBe("tag:a\\b");
    expect(termFor("source", "review|rehearsal")).toBe(`source:"review|rehearsal"`);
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

  it("narrows ahead of the listed fields", () => {
    expect(withTerm("| tags", "tag:spike")).toBe("tag:spike | tags");
    expect(withTerm("alpha OR beta | tags", "-tag:spike")).toBe("(alpha OR beta) -tag:spike | tags");
    expect(withTerm("tag:spike |", "tag:spike")).toBe("tag:spike |");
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
  const project = (filter?: V2Project["filter"], queue = lanes) => ({ queue, roadmap: queue, filter, fields: ["tags"] }) as unknown as V2Project;

  it("shows everything for a blank expression, whatever the project carries", () => {
    const shown = shownBy(project({ expression: "x", matches: ["a"] }), "  ");
    expect(shown.answered).toBe(true);
    expect(matchingItems(shown, lanes[1])).toEqual(["c", "a", "b"]);
    expect(tally(shown, 3, 3)).toBe("3");
    expect(lanesFor(shown, "queue").map((l) => l.state)).toEqual(["pending", "inbox"]);
  });

  it("keeps the lane's order and an Inbox that has captures", () => {
    const shown = shownBy(project({ expression: "x", matches: ["b", "c"] }), "x");
    expect(matchingItems(shown, lanes[1])).toEqual(["c", "b"]);
    expect(lanesFor(shown, "queue").map((l) => l.state)).toEqual(["pending", "inbox"]);
    expect(tally(shown, 0, 2)).toBe("0 of 2");
    expect(tally(shown, 0, 0)).toBe("0");
    expect(lanesFor(shownBy(project({ expression: "x", matches: ["b"] }, lanes.slice(0, 2)), "x"), "queue").map((l) => l.state)).toEqual(["pending"]);
  });

  it("takes its fields from the answer its items come from", () => {
    const answer = (expression: string) => shownBy(project({ expression, matches: ["c", "a", "b"], fields: ["milestone"] }), expression);
    expect(answer("x | milestone").fields).toEqual(["milestone"]);
    expect(tally(answer("x | milestone"), 3, 3)).toBe("3 of 3");
    expect(tally(answer("| milestone"), 3, 3)).toBe("3");
    expect(shownBy(project({ expression: "| milestone", matches: [], fields: ["milestone"] }), "").fields).toEqual(["tags"]);
  });

  it("hides lanes without changing matches, keeping Inbox unless explicitly hidden", () => {
    const view = (hide: string[]) => shownBy(project({ expression: "x", matches: ["d"], hide }), "x");
    const lanes = (hide: string[]) => lanesFor(view(hide), "roadmap").map((lane) => lane.state);
    expect(lanes([])).toEqual(["building", "pending", "inbox"]);
    expect(lanes(["empty"])).toEqual(["inbox"]);
    expect(lanes(["inbox"])).toEqual(["building", "pending"]);
    expect(lanes(["empty", "inbox"])).toEqual([]);
    expect(lanesFor(view(["inbox"]), "queue")).toEqual([]);
    expect(view(["inbox"]).selected?.size).toBe(1);
    const empty = shownBy(project({ expression: "x", matches: [], hide: ["empty"] }), "x");
    expect(lanesFor(empty, "roadmap").map((l) => l.state)).toEqual(["inbox"]);
    expect(lanesFor(empty, "queue").map((l) => l.state)).toEqual(["inbox"]);
  });

  it("shows no items for another expression's answer, or an unreadable one", () => {
    for (const filter of [undefined, { expression: "y", matches: ["a"] }, { expression: "x", error: { column: 1, message: "no" } }]) {
      const shown = shownBy(project(filter), "x");
      expect(shown.answered).toBe(filter?.expression === "x");
      expect(matchingItems(shown, lanes[1])).toEqual([]);
      expect(tally(shown, 0, 3)).toBe("– of 3");
    }
  });
});
