import type { V2FieldDiagnostic, V2FieldEdits, V2Item } from "./api";
import { bodyOf } from "./ItemModal";
import { itemOf } from "./v2";

// the structured editor's draft arithmetic: what the form opens with, what
// a save sends, and which values carry the "item only" mark. pure, so the
// page stays thin and vitest pins the rules.

// Field is one the form can offer: tags, or a slot in the shape the project
// declared when the form opened. declared is the project's suggestions, left
// out when it declares no tags. opened is the item's value, with one entry at
// most when many is false. a field the reader could not read is malformed,
// and never sent.
export type Field = {
  name: string;
  many: boolean;
  declared?: string[];
  opened: string[];
  malformed?: V2FieldDiagnostic;
};

// Baseline is the item as the form opened it: the values it compares the
// draft against and the hash every save from this draft carries.
export type Baseline = { hash: string; title: string; body: string; fields: Field[] };

// FieldDraft is one field's row. text is a single value, or for a list what
// is typed and not yet added; a save counts it. a field with nothing in it
// has no row until it is added.
export type FieldDraft = { shown: boolean; list: string[]; text: string };

// Draft is the form's state, its fields beside the baseline's by position.
export type Draft = { title: string; body: string; fields: FieldDraft[] };

// baselineOf reads the form's values from one item detail response.
export function baselineOf(item: V2Item): Baseline {
  const { tags, slots } = item.vocabulary;
  const malformed = (name: string) => item.fieldDiagnostics.find((d) => d.field === name);
  return {
    hash: item.hash,
    title: item.summary.title,
    body: bodyOf(item.content),
    fields: [
      { name: "tags", many: true, declared: tags, opened: [...item.summary.tags], malformed: malformed("tags") },
      ...slots.map(({ name, many, values }) => ({
        name,
        many,
        declared: values,
        opened: [...(itemOf(item.summary.slots, name) ?? [])],
        malformed: malformed(name),
      })),
    ],
  };
}

const empty: FieldDraft = { shown: false, list: [], text: "" };

export function draftOf(base: Baseline): Draft {
  return {
    title: base.title,
    body: base.body,
    fields: base.fields.map((field) => ({
      shown: Boolean(field.malformed) || field.opened.some((value) => value.trim()),
      list: field.many ? [...field.opened] : [],
      text: field.many ? "" : (field.opened[0] ?? ""),
    })),
  };
}

// withField is the draft with one field changed.
export function withField(draft: Draft, index: number, change: Partial<FieldDraft>): Draft {
  return { ...draft, fields: draft.fields.map((field, i) => (i === index ? { ...field, ...change } : field)) };
}

// withoutField takes a field's row away, and its value with it.
export function withoutField(draft: Draft, index: number): Draft {
  return withField(draft, index, empty);
}

// withEntry adds one typed value to a list: trimmed, ignored when blank or
// already there.
export function withEntry(list: string[], text: string): string[] {
  const value = text.trim();
  if (!value || list.includes(value)) return list;
  return [...list, value];
}

export function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// editsOf is the sparse request: only what differs from the baseline. a slot
// goes by name under the shape it was edited in, so an empty string or an
// empty list still says which. a malformed field is left out whatever the
// draft says, so a save keeps it as written. the body is compared against the
// editor's own initial text, so an untouched body is never sent and keeps its
// line endings.
export function editsOf(base: Baseline, draft: Draft): V2FieldEdits {
  const edits: V2FieldEdits = {};
  if (draft.title !== base.title) edits.title = draft.title;
  base.fields.forEach((field, i) => {
    const { list, text } = draft.fields[i];
    if (field.malformed) return;
    if (field.many) {
      const values = withEntry(list, text);
      if (sameList(values, field.opened)) return;
      if (field.name === "tags") edits.tags = values;
      else edits.many = { ...edits.many, [field.name]: values };
      return;
    }
    // an untouched value is never sent, even one written with spaces around
    // it; a changed one goes out trimmed, unless trimming lands it back on
    // the opening value.
    const opened = field.opened[0] ?? "";
    const value = text.trim();
    if (text !== opened && value !== opened) edits.one = { ...edits.one, [field.name]: value };
  });
  if (draft.body !== base.body) edits.body = draft.body;
  return edits;
}

export function isDirty(base: Baseline, draft: Draft): boolean {
  return Object.keys(editsOf(base, draft)).length > 0;
}

// suggestionsFor is what a field offers: the project's values it does not
// hold yet, in the project's order, narrowed by what has been typed.
export function suggestionsFor(field: Field, draft: FieldDraft, typed: string): string[] {
  const wanted = typed.trim().toLowerCase();
  return (field.declared ?? []).filter(
    (value) => !(field.many ? draft.list.includes(value) : draft.text.trim() === value) && value.toLowerCase().includes(wanted),
  );
}

// itemOnly marks a value missing from the project's suggestions. a slot has to
// carry a list, so an empty one says free-form and marks nothing.
export function itemOnly(value: string, declared: string[] = []): boolean {
  return declared.length > 0 && value !== "" && !declared.includes(value);
}

// conflictText is what either editor says when the hash guard refuses its
// save.
export const conflictText = "The file changed on disk. Your unsaved draft is still open.";
