import { describe, expect, it } from "vitest";
import type { V2ItemSummary } from "./api";
import {
  batchFields,
  batchOf,
  choicesFor,
  instructionFor,
  operationsFor,
  quoted,
  taking,
  type BatchPick,
  type Instruction,
  type Operation,
} from "./batch";

const [tags, milestone, subsystem] = batchFields({
  tags: ["epic", "story"],
  slots: [
    { name: "milestone", many: false, values: ["v0.1.x"] },
    { name: "subsystem", many: true, values: ["ui", "cli"] },
  ],
  problems: [],
});

function pick(slug: string, over: Partial<V2ItemSummary> = {}): BatchPick {
  const item = { title: slug.toUpperCase(), state: "pending", hash: `hash-${slug}`, tags: [], slots: {}, ...over };
  return { slug, item: item as unknown as V2ItemSummary };
}

const ask = (field: typeof tags, operation: Operation, ...list: string[]): Instruction => ({
  ...instructionFor(field),
  operation,
  ...(field.many ? { list } : { text: list[0] ?? "" }),
});

// shown writes a preview as the row reads it: -gone, +new.
const shown = (batch: ReturnType<typeof batchOf>, slug: string, field: string) =>
  batch.previews
    .get(slug)
    ?.get(field)
    ?.map(({ value, change }) => ({ added: "+", removed: "-", none: "" })[change ?? "none"] + value)
    .join(" ");

// one instruction on one item's list: what it sends and what it shows.
const onList = (before: string[], operation: Operation, ...list: string[]) => {
  const batch = batchOf({ picks: [pick("a", { slots: { subsystem: before } })], instructions: [ask(subsystem, operation, ...list)] });
  return [batch.items[0].many?.subsystem, shown(batch, "a", "subsystem"), batch.changed];
};

const a = pick("a", { tags: ["story", "spike"], slots: { milestone: ["v0.1.x"] } });
const b = pick("b", { tags: ["story"], slots: { subsystem: ["cli"] } });
const c = pick("c", { tags: ["epic", "spike"], slots: { subsystem: ["ui"] } });

describe("batchOf", () => {
  it("previews, counts and sends the same change, item by item", () => {
    const batch = batchOf({ picks: [a, b, c], instructions: [ask(milestone, "set", "v0.1.x"), ask(subsystem, "add", "ui"), ask(tags, "remove", "spike")] });
    expect(batch.items).toEqual([
      { slug: "a", expectedHash: "hash-a", tags: ["story"], many: { subsystem: ["ui"] } },
      { slug: "b", expectedHash: "hash-b", one: { milestone: "v0.1.x" }, many: { subsystem: ["cli", "ui"] } },
      { slug: "c", expectedHash: "hash-c", tags: ["epic"], one: { milestone: "v0.1.x" } },
    ]);
    expect(["a", "b", "c"].map((slug) => ["tags", "milestone", "subsystem"].map((field) => shown(batch, slug, field)))).toEqual([
      ["story -spike", "v0.1.x", "+ui"],
      ["story", "+v0.1.x", "cli +ui"],
      ["epic -spike", "+v0.1.x", "ui"],
    ]);
    expect([batch.changed, batch.ready]).toEqual([3, true]);
  });

  it("sends a pick with nothing to change as its guard alone", () => {
    const batch = batchOf({ picks: [a, b], instructions: [ask(milestone, "set", "v0.1.x")] });
    expect(batch.items[0]).toEqual({ slug: "a", expectedHash: "hash-a" });
    expect([batch.changed, batch.ready]).toEqual([1, true]);
    expect(batchOf({ picks: [a], instructions: [ask(milestone, "set", "v0.1.x")] })).toMatchObject({ changed: 0, ready: false });
  });

  it("replaces a list in the order entered, tags included", () => {
    const batch = batchOf({ picks: [a, c], instructions: [ask(tags, "replace", "story", "epic")] });
    expect(batch.items.map((item) => item.tags)).toEqual([["story", "epic"], ["story", "epic"]]);
    expect([shown(batch, "a", "tags"), shown(batch, "c", "tags")]).toEqual(["story +epic -spike", "+story epic -spike"]);
    expect(onList(["ui", "cli"], "replace", "cli", "ui")).toEqual([["cli", "ui"], "cli ui", 1]);
    expect(onList(["cli", "ui"], "replace", "cli", "ui")).toEqual([undefined, "cli ui", 0]);
  });

  it("adds what is missing and removes every exact match", () => {
    expect(onList(["ui", "x", "ui"], "remove", "ui", "X")).toEqual([["x"], "-ui x -ui", 1]);
    expect(onList(["x"], "add", "ui", "x", "cli")).toEqual([["x", "ui", "cli"], "x +ui +cli", 1]);
    expect(onList(["x"], "remove", "ui")).toEqual([undefined, "x", 0]);
  });

  it("keeps blank entries beside a value and not alone", () => {
    expect(onList(["", "x"], "add", "ui")).toEqual([["", "x", "ui"], "x +ui", 1]);
    expect(onList(["", "x", "ui"], "remove", "ui")).toEqual([["", "x"], "x -ui", 1]);
    expect(onList([" ", "ui"], "remove", "ui")[0]).toEqual([]);
    expect(onList([" ", "ui"], "clear")[0]).toEqual([]);
  });

  it("clears each shape, and leaves an empty or blank field as written", () => {
    const clears = [ask(milestone, "clear"), ask(subsystem, "clear"), ask(tags, "clear")];
    const full = pick("full", { tags: ["story"], slots: { milestone: ["v1"], subsystem: ["ui"] } });
    const blank = pick("blank", { tags: [""], slots: { milestone: [""] } });
    const batch = batchOf({ picks: [full, blank], instructions: clears });
    expect(batch.items).toEqual([
      { slug: "full", expectedHash: "hash-full", tags: [], one: { milestone: "" }, many: { subsystem: [] } },
      { slug: "blank", expectedHash: "hash-blank" },
    ]);
    expect(batch.changed).toBe(1);
  });

  it("waits for every row to say something", () => {
    const batch = batchOf({ picks: [a], instructions: [ask(tags, "remove", "spike"), ask(subsystem, "add")] });
    expect(batch).toMatchObject({ changed: 1, ready: false });
    expect(batchOf({ picks: [a], instructions: [] })).toMatchObject({ changed: 0, ready: false });
  });

  it("names a requested field that cannot be read, and leaves one that was not asked for", () => {
    const wrong = pick("wrong", { tags: ["spike"], unreadableFields: ["subsystem"] });
    expect(batchOf({ picks: [wrong, b], instructions: [ask(subsystem, "add", "ui")] })).toMatchObject({
      repairs: [{ title: "WRONG", field: "subsystem" }],
      changed: 1,
      ready: false,
    });
    expect(batchOf({ picks: [wrong], instructions: [ask(tags, "remove", "spike")] })).toMatchObject({ repairs: [], ready: true });
  });

  it("trims what was typed and keeps a chosen value as it is", () => {
    const sent = (...instructions: Instruction[]) => batchOf({ picks: [b], instructions }).items[0];
    expect(sent({ ...ask(subsystem, "add", "ui"), text: " daemon " }).many).toEqual({ subsystem: ["cli", "ui", "daemon"] });
    expect(sent(ask(milestone, "set", " v2 ")).one).toEqual({ milestone: "v2" });
    expect(sent({ ...ask(milestone, "set"), ...taking(ask(milestone, "set"), " v2 ") }).one).toEqual({ milestone: " v2 " });
    expect(sent({ ...ask(tags, "add"), ...taking(ask(tags, "add"), " x ") }).tags).toEqual(["story", " x "]);
    expect(["", " x ", "x y"].map(quoted)).toEqual(['""', '" x "', "x y"]);
  });
});

describe("the choices", () => {
  const picks = [a, b, c, pick("d", { tags: ["later", "later", " "] })];
  const offered = (instruction: Instruction, typed = "") => choicesFor(instruction, picks, typed).map(({ value, carried }) => `${value} ${carried}`);

  it("offers what each shape can do", () => {
    expect(operationsFor(milestone)).toEqual(["set", "clear"]);
    expect(operationsFor(tags)).toEqual(["add", "remove", "replace", "clear"]);
  });

  it("puts what the picks hold after the suggestions, counted once an item", () => {
    expect(offered(ask(tags, "add"))).toEqual(["epic 1", "story 2", "spike 2", "later 1"]);
    expect(offered(ask(tags, "add", "story"), " E")).toEqual(["epic 1", "spike 2", "later 1"]);
    expect(offered(ask(milestone, "set"))).toEqual(["v0.1.x 1"]);
  });

  it("offers only what is there to remove", () => {
    expect(offered(ask(subsystem, "remove"))).toEqual(["ui 1", "cli 1"]);
    expect(choicesFor(ask(subsystem, "remove"), [a], "")).toEqual([]);
  });
});
