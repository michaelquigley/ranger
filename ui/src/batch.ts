import type { V2ItemSummary, V2MetadataItem, V2Project } from "./api";
import { sameList, withEntry } from "./editor";
import type { Shown } from "./expression";
import { itemOf } from "./v2";

// the arithmetic of editing metadata on picked queue items. one reading of
// the instructions gives what the rows preview, how many items will change
// and what is sent. pure, so vitest pins that they agree.

// BatchField is one the form can offer: tags, or a slot the project declares.
export type BatchField = { name: string; many: boolean; declared?: string[] };

export function batchFields({ tags, slots }: V2Project["vocabulary"]): BatchField[] {
  return [{ name: "tags", many: true, declared: tags }, ...slots.map(({ name, many, values }) => ({ name, many, declared: values }))];
}

export type Operation = "set" | "add" | "remove" | "replace" | "clear";

// operationsFor is what a field can be asked to do, the first one chosen.
export function operationsFor(field: BatchField): Operation[] {
  return field.many ? ["add", "remove", "replace", "clear"] : ["set", "clear"];
}

// Instruction is one row of the form. text is a single value, or for a list
// what is typed and not yet added, which counts. chosen says a single value
// came from a suggestion, so it is kept as written instead of trimmed.
export type Instruction = { field: BatchField; operation: Operation; list: string[]; text: string; chosen: boolean };

export function instructionFor(field: BatchField): Instruction {
  return { field, operation: operationsFor(field)[0], list: [], text: "", chosen: false };
}

// taking is a suggestion's value put into an instruction, exactly as it is.
export function taking({ field, list }: Instruction, value: string): Partial<Instruction> {
  if (!field.many) return { text: value, chosen: true };
  return { list: list.includes(value) ? list : [...list, value], text: "" };
}

// BatchPick is a picked item as it was when the form opened, its hash with it.
export type BatchPick = { slug: string; item: V2ItemSummary };

// BatchDraft is the queue as the form opened on it, and the rows of the form.
export type BatchDraft = { shown: Shown; picks: BatchPick[]; instructions: Instruction[] };

const nonblank = (value: string) => value.trim() !== "";

function valuesOn(item: V2ItemSummary, field: BatchField): string[] {
  return field.name === "tags" ? item.tags : (itemOf(item.slots, field.name) ?? []);
}

function valuesAsked({ field, list, text, chosen }: Instruction): string[] {
  if (field.many) return withEntry(list, text);
  const value = chosen ? text : text.trim();
  return value ? [value] : [];
}

function complete(instruction: Instruction): boolean {
  return instruction.operation === "clear" || valuesAsked(instruction).length > 0;
}

// after is what an item's field holds once an instruction is carried out.
// blank entries stay beside other values, and a field left with nothing else
// is cleared.
function after(instruction: Instruction, before: string[]): string[] {
  const asked = valuesAsked(instruction);
  switch (instruction.operation) {
    case "set":
    case "replace":
      return asked;
    case "add":
      return [...before, ...asked.filter((value) => !before.includes(value))];
    case "remove": {
      const kept = before.filter((value) => !asked.includes(value));
      return kept.length === before.length || kept.some(nonblank) ? kept : [];
    }
    case "clear":
      return before.some(nonblank) ? [] : before;
  }
}

// Mark is one value of a previewed field, in the order it is shown.
export type Mark = { value: string; change?: "added" | "removed" };

// marksOf sets a field's change out: a replacement in its resulting order with
// what goes after it, and anything else in the item's own order with what
// comes after it. a blank shows only when it goes.
function marksOf(operation: Operation, before: string[], result: string[]): Mark[] {
  let marks: Mark[];
  if (operation === "replace") {
    const going = [...before];
    marks = result.map((value) => {
      const at = going.indexOf(value);
      if (at < 0) return { value, change: "added" };
      going.splice(at, 1);
      return { value };
    });
    marks.push(...going.map((value): Mark => ({ value, change: "removed" })));
  } else {
    marks = before.map((value) => (result.includes(value) ? { value } : { value, change: "removed" }));
    marks.push(...result.filter((value) => !before.includes(value)).map((value): Mark => ({ value, change: "added" })));
  }
  return marks.filter(({ value, change }) => change || nonblank(value));
}

export type Batch = {
  // previews holds every picked item's marks by slug, then by field. a field
  // that could not be read has none.
  previews: Map<string, Map<string, Mark[]>>;
  // items is the request: every pick in queue order, with only what differs.
  items: V2MetadataItem[];
  changed: number;
  // repairs are the requested fields that cannot be read, item by item.
  repairs: { title: string; field: string }[];
  ready: boolean;
};

export function batchOf({ picks, instructions }: Pick<BatchDraft, "picks" | "instructions">): Batch {
  const batch: Batch = { previews: new Map(), items: [], changed: 0, repairs: [], ready: false };
  for (const { slug, item } of picks) {
    const target: V2MetadataItem = { slug, expectedHash: item.hash };
    const previews = new Map<string, Mark[]>();
    let changes = false;
    for (const instruction of instructions) {
      const { name, many } = instruction.field;
      if (item.unreadableFields?.includes(name)) {
        batch.repairs.push({ title: item.title || slug, field: name });
        continue;
      }
      const before = valuesOn(item, instruction.field);
      const result = complete(instruction) ? after(instruction, before) : before;
      previews.set(name, marksOf(instruction.operation, before, result));
      if (sameList(before, result)) continue;
      changes = true;
      // a slot goes under the shape it was edited in, so an empty value
      // still says which one it clears.
      if (name === "tags") target.tags = result;
      else if (many) target.many = { ...target.many, [name]: result };
      else target.one = { ...target.one, [name]: result[0] ?? "" };
    }
    if (changes) batch.changed++;
    batch.previews.set(slug, previews);
    batch.items.push(target);
  }
  batch.ready = batch.changed > 0 && batch.repairs.length === 0 && instructions.every(complete);
  return batch;
}

// Choice is a value to offer, and how many of the picks carry it.
export type Choice = { value: string; carried: number };

// choicesFor offers the project's suggestions, then whatever else the picks
// hold, narrowed by what has been typed. remove offers only what they hold.
export function choicesFor(instruction: Instruction, picks: BatchPick[], typed: string): Choice[] {
  const { field, operation, list } = instruction;
  const held = picks.map(({ item }) => valuesOn(item, field));
  const taken = field.many ? list : valuesAsked(instruction);
  const wanted = typed.trim().toLowerCase();
  return [...new Set([...(field.declared ?? []), ...held.flat()])]
    .filter((value) => nonblank(value) && !taken.includes(value) && value.toLowerCase().includes(wanted))
    .map((value) => ({ value, carried: held.filter((values) => values.includes(value)).length }))
    .filter(({ carried }) => operation !== "remove" || carried > 0);
}

// quoted shows a value whose edges would otherwise not be seen.
export function quoted(value: string): string {
  return value === "" || value !== value.trim() ? `"${value}"` : value;
}
