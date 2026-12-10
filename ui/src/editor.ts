import type { V2FieldEdits, V2Item, V2Suggestions } from "./api";
import { bodyOf } from "./ItemModal";

// the structured editor's draft arithmetic: what the form opens with, what
// a save sends, and which values carry the "item only" mark. pure, so the
// page stays thin and vitest pins the rules.

export const kinds = ["epic", "story", "defect", "punchlist"] as const;

export type ListField = "tags" | "subsystems";
export type OptionalField = "kind" | ListField | "milestone";

// Baseline is the item as the form opened it: the values it compares the
// draft against and the hash every save from this draft carries. a field
// the reader reported unreadable is in malformed and never sent.
export type Baseline = {
  hash: string;
  title: string;
  body: string;
  kind: string;
  tags: string[];
  subsystems: string[];
  milestone: string;
  malformed: OptionalField[];
};

// Draft is the form's state. tagText and subsystemText hold what is typed
// in a list's entry box and not yet added; a save counts it.
export type Draft = {
  title: string;
  body: string;
  kind: string;
  tags: string[];
  subsystems: string[];
  milestone: string;
  tagText: string;
  subsystemText: string;
};

// baselineOf reads the form's values from one item detail response. an
// absent field and `tags: []` or `milestone: ""` alike open as unset.
export function baselineOf(item: V2Item): Baseline {
  return {
    hash: item.hash,
    title: item.summary.title,
    body: bodyOf(item.content),
    kind: item.summary.kind ?? "",
    tags: [...item.summary.tags],
    subsystems: [...(item.subsystems ?? [])],
    milestone: item.milestone ?? "",
    malformed: item.fieldDiagnostics.map((d) => d.field),
  };
}

export function draftOf(base: Baseline): Draft {
  return {
    title: base.title,
    body: base.body,
    kind: base.kind,
    tags: [...base.tags],
    subsystems: [...base.subsystems],
    milestone: base.milestone,
    tagText: "",
    subsystemText: "",
  };
}

// withEntry adds one typed value to a list: trimmed, ignored when blank or
// already there.
export function withEntry(list: string[], text: string): string[] {
  const value = text.trim();
  if (!value || list.includes(value)) return list;
  return [...list, value];
}

// listOf is the list a save sends for a field: its entries plus any
// nonblank text still waiting in the entry box.
export function listOf(draft: Draft, field: ListField): string[] {
  return field === "tags" ? withEntry(draft.tags, draft.tagText) : withEntry(draft.subsystems, draft.subsystemText);
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// editsOf is the sparse request: only the fields whose value differs from
// the baseline. a malformed field is left out whatever the draft says, so
// a save keeps it as written. the body is compared against the editor's own
// initial text, so an untouched body is never sent and keeps its line
// endings.
export function editsOf(base: Baseline, draft: Draft): V2FieldEdits {
  const edits: V2FieldEdits = {};
  const readable = (field: OptionalField) => !base.malformed.includes(field);
  if (draft.title !== base.title) edits.title = draft.title;
  if (readable("kind") && draft.kind !== base.kind) edits.kind = draft.kind;
  for (const field of ["tags", "subsystems"] as const) {
    const list = listOf(draft, field);
    if (readable(field) && !sameList(list, base[field])) edits[field] = list;
  }
  // an untouched milestone is never sent, even one written with spaces
  // around it; a changed one goes out trimmed, unless trimming lands it back
  // on the opening value.
  if (readable("milestone") && draft.milestone !== base.milestone) {
    const milestone = draft.milestone.trim();
    if (milestone !== base.milestone) edits.milestone = milestone;
  }
  if (draft.body !== base.body) edits.body = draft.body;
  return edits;
}

export function isDirty(base: Baseline, draft: Draft): boolean {
  return Object.keys(editsOf(base, draft)).length > 0;
}

// declaredList is the project's list for a field, or undefined when the
// project declares none. a vocabulary that failed to load declares none.
export function declaredList(suggestions: V2Suggestions, field: ListField | "milestone"): string[] | undefined {
  if (suggestions.error) return undefined;
  return field === "milestone" ? suggestions.milestones : suggestions[field];
}

// itemOnly marks a value the project's declared list does not hold. a
// declared empty list marks every value; an undeclared field marks none.
export function itemOnly(value: string, declared: string[] | undefined): boolean {
  return declared !== undefined && value !== "" && !declared.includes(value);
}

// conflictText is what either editor says when the hash guard refuses its
// save.
export const conflictText = "The file changed on disk. Your unsaved draft is still open.";
