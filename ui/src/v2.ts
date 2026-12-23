import type { V2Flag, V2GitMark, V2Item, V2ItemSummary, V2Need, V2Progress, V2Stage } from "./api";
import type { Doc } from "./route";

// the words the v2 surfaces put on what the payload carries. pure, so the
// renderers stay thin and the wording is tested in one place.

// progressText is where an item's plan stands, in any lane. undefined without
// a readable plan.
export function progressText(progress: V2Progress | undefined): string | undefined {
  if (!progress) return undefined;
  switch (progress.position) {
    case "plan-in-review":
      return "plan in review";
    case "planned":
      return "planned";
    case "ready-to-hand-off":
      return "ready to hand off";
    case "no-stages":
      return "no stages listed";
    case "complete":
      return "every stage accepted";
    case "current-stage": {
      const where = `stage ${progress.number} of ${progress.total}`;
      return progress.status ? `${where}, ${progress.status}` : where;
    }
  }
}

// verdictText labels a posted verdict with its broker.
export function verdictText(progress: V2Progress | undefined): string | undefined {
  const verdict = progress?.verdict;
  if (!verdict || !verdict.value) return undefined;
  return `${verdict.broker}: ${verdict.value}`;
}

// checklistText is what is left of the prompt's checklist, as "2 open of 4",
// and checkedText what is done.
export function checklistText(item: V2ItemSummary): string | undefined {
  if (item.checklist.total === 0) return undefined;
  return `${item.checklist.open} open of ${item.checklist.total}`;
}

export function checkedText(item: V2ItemSummary): string | undefined {
  const { open, total } = item.checklist;
  return total === 0 ? undefined : `${total - open} of ${total} checked`;
}

// gitMarks lists what git reports for an item or the order file, in a fixed
// order. empty when git reported nothing, and when it could not answer.
export function gitMarks(mark: V2GitMark | undefined): string[] {
  if (!mark) return [];
  const marks: string[] = [];
  if (mark.new) marks.push("new");
  if (mark.staged) marks.push("staged");
  if (mark.unstaged) marks.push("unstaged");
  return marks;
}

// needText is one Needs-you line: the request itself, or the acceptance a
// built stage is waiting on.
export function needText(need: V2Need): string {
  if (need.acceptance) return "built, waiting for acceptance";
  return need.request ?? "";
}

// flagText says why a flag was raised, from the fields its kind carries.
export function flagText(flag: V2Flag): string {
  const target = flag.target ?? "";
  switch (flag.kind) {
    case "malformed":
      return flag.diagnostic ?? "malformed";
    case "slug-mismatch":
      return `the title's slug is ${target}, not the directory name`;
    case "still-building":
      return "every stage is accepted and the item is still building";
    case "missing-link":
      return `links to ${target}, which is not there`;
    case "missing-order-item":
      return `.ranger/order.yaml line ${flag.line} names ${target}, which is not there`;
    case "missing-stage":
      return `the plan lists ${target}, which has no file`;
    case "unlisted-stage":
      return `stages/${target}.md is not in the plan`;
    case "unreadable-plan":
      return `plan.md cannot be read: ${flag.diagnostic ?? ""}`;
    case "unreadable-stage":
      return `stages/${target}.md cannot be read: ${flag.diagnostic ?? ""}`;
  }
}

// flagGroups folds an item's flags into one mark per kind, with every
// reason. kinds keep the order they were raised in.
export function flagGroups(flags: V2Flag[]): { kind: string; reasons: string[] }[] {
  const groups: { kind: string; reasons: string[] }[] = [];
  for (const flag of flags) {
    let group = groups.find((g) => g.kind === flag.kind);
    if (!group) {
      group = { kind: flag.kind, reasons: [] };
      groups.push(group);
    }
    group.reasons.push(flagText(flag));
  }
  return groups;
}

// itemOf looks an item up by directory name in the payload's map, own
// keys only, so a name such as "constructor" is never mistaken for an
// item.
export function itemOf<T>(items: Record<string, T>, slug: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(items, slug) ? items[slug] : undefined;
}

export type StageRow = {
  name: string;
  number?: number;
  listed: boolean;
  stage?: V2Stage;
};

// stageRows orders an item's stages as the item page lists them: the
// plan's stages in order, numbered by position and including ones with no
// file, then any stage file the plan does not list, by name.
export function stageRows(item: V2Item): StageRow[] {
  const rows: StageRow[] = [];
  const listed = item.plan?.stages ?? [];
  listed.forEach((name, i) => {
    if (rows.some((r) => r.name === name)) return;
    rows.push({ name, number: i + 1, listed: true, stage: itemOf(item.stages, name) });
  });
  for (const name of Object.keys(item.stages).sort()) {
    if (!listed.includes(name)) rows.push({ name, listed: false, stage: item.stages[name] });
  }
  return rows;
}

// stageFact is what a stage's file records about it, in a few words.
export function stageFact(row: StageRow): string {
  if (!row.stage) return "no file";
  if (row.stage.error) return "cannot be read";
  if (row.stage.accepted) return `accepted ${row.stage.accepted}`;
  if (row.stage.status === "built") return "built, waiting for acceptance";
  return row.stage.status ?? "planned";
}

// docFile is the file a document is read from, by path from the item's
// directory, and undefined for index.md, whose text comes with the item.
export function docFile(doc: Doc): string | undefined {
  if (doc.stage !== undefined) return `stages/${doc.stage}.md`;
  return doc.tab === "overview" ? undefined : `${doc.tab}.md`;
}

// itemTextPaths names the files under the item's directory whose text the
// item page shows beside index.md, by path relative to that directory.
export function itemTextPaths(item: V2Item): string[] {
  const paths: string[] = [];
  if (item.hasDesign) paths.push("design.md");
  if (item.plan || item.planError) paths.push("plan.md");
  for (const row of stageRows(item)) {
    if (row.stage) paths.push(`stages/${row.name}.md`);
  }
  return paths;
}

// deleteWarning is delete's confirm: what goes, counted in files, and the
// risk for work git has not got. the count is index.md plus every other
// file the item's directory holds.
export function deleteWarning(slug: string, files: number, git: V2GitMark | undefined): string {
  const count = files === 1 ? "1 file" : `${files} files`;
  const marks = gitMarks(git);
  const risk =
    marks.length > 0
      ? `it has uncommitted changes (${marks.join(", ")}), and git has no history to recover them from.`
      : "anything in it that is not committed has no git history to recover it from.";
  return `delete ${slug}? this removes its directory, ${count}, and any line the order file holds for it. ${risk}`;
}
