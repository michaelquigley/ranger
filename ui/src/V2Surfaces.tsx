import { DndContext, DragOverlay, MeasuringStrategy } from "@dnd-kit/core";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { V2Flag, V2ItemSummary, V2Lane, V2Need, V2Order, V2Outcome, V2Project } from "./api";
import { batchOf, type Batch, type BatchDraft } from "./batch";
import { lanesFor, tally, matchingItems, type Shown } from "./expression";
import { labelColor, sortedTags } from "./labels";
import { followLink } from "./nav";
import { addressOf } from "./where";
import { docPath, itemPath } from "./route";
import {
  checkedText,
  checklistText,
  flagGroups,
  flagText,
  gitMarks,
  itemOf,
  needText,
  progressText,
  verdictText,
} from "./v2";
import { BatchForm, Marks } from "./V2Batch";
import { useDragItem, useLaneDrop, useViewDrag } from "./V2Drag";
import { useQueuePicks } from "./V2Picks";
import type { Neighbor } from "./v2drag";
import type { V2Actions } from "./V2Shell";

// the four list surfaces of a v2 project. each renders from the one
// project payload. the roadmap and the queue show the items their filter
// keeps and the fields it lists, in the one shared order, and take the operator's drag; Needs you and
// Flags only read.

// Narrow adds a term to the view's filter, or with exclude its opposite.
export type Narrow = (name: string, value: string, exclude: boolean) => void;

type ViewProps = { shown: Shown; actions: V2Actions; narrow: Narrow };

export function RoadmapView({ shown: live, actions, narrow }: ViewProps) {
  const { shown, active, at, dndProps } = useViewDrag("roadmap", live, actions);
  const project = shown.project;
  const lanes = active ? project.roadmap : lanesFor(shown, "roadmap");
  const dragged = active ? itemOf(project.items, active) : undefined;
  return (
    <>
      <OrderStatus order={project.order} />
      <DndContext measuring={{ droppable: { strategy: MeasuringStrategy.Always } }} {...dndProps}>
        <div className={lanes.length < project.roadmap.length ? "board fill-lanes" : "board"}>
          {lanes.map((lane) => (
            <RoadmapLane key={lane.state} lane={lane} shown={shown} at={at} narrow={narrow} />
          ))}
        </div>
        <DragOverlay>
          {active && dragged && (
            <div className={gitMarks(dragged.git).length > 0 ? "card card-overlay card-dirty" : "card card-overlay"}>
              <CardFace slug={active} item={dragged} fields={shown.fields} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </>
  );
}

type LaneProps = { lane: V2Lane; shown: Shown; at?: Neighbor; narrow: Narrow };
type ItemProps = { slug: string; shown: Shown; at?: Neighbor; narrow: Narrow };

// dropClass marks the edge of the item a drop would land against.
function dropClass(slug: string, at: Neighbor | undefined): string {
  return at?.neighbor === slug ? ` drop-${at.side}` : "";
}

function RoadmapLane({ lane, shown, at, narrow }: LaneProps) {
  const ref = useLaneDrop(lane.state);
  const items = matchingItems(shown, lane);
  return (
    <div className="lane" ref={ref}>
      <h2>
        {lane.state} <span className="count">{tally(shown, items.length, lane.items.length)}</span>
      </h2>
      <div className="cards">
        {items.map((slug) => (
          <V2Card key={slug} slug={slug} shown={shown} at={at} narrow={narrow} />
        ))}
      </div>
    </div>
  );
}

function gitTitle(item: V2ItemSummary): string | undefined {
  const marks = gitMarks(item.git);
  return marks.length ? `Git: ${marks.join(" · ")}` : undefined;
}

function V2Card({ slug, shown, at, narrow }: ItemProps) {
  const drag = useDragItem(slug);
  const item = itemOf(shown.project.items, slug);
  if (!item) return null;
  const git = gitTitle(item);
  return (
    <div
      ref={drag.ref}
      style={drag.style}
      {...drag.listeners}
      className={(git ? "card v2-card card-dirty" : "card v2-card") + dropClass(slug, at)}
      title={git}
    >
      <CardFace slug={slug} item={item} fields={shown.fields} live={{ project: shown.project.project, narrow }} />
      {git && <span className="sr-only">{git}</span>}
    </div>
  );
}

// Live is what a card in its lane has and the copy under the pointer does not:
// somewhere for its links to go and its values to narrow.
// Without narrow its values are only shown.
type Live = { project: string; narrow?: Narrow };
type FaceProps = { slug: string; item: V2ItemSummary; fields: string[]; live?: Live };

// CardFace is the card's presentation alone, shared by the card in its
// lane and the copy that follows the pointer, which has nothing to press. the
// title's link covers the live card, and its other controls sit above that.
function CardFace({ slug, item, fields, live }: FaceProps) {
  return (
    <>
      <div className="card-title">
        {live ? (
          <a className="card-link" href={addressOf(itemPath(live.project, slug))} onClick={followLink} draggable={false}>
            {item.title || slug}
          </a>
        ) : (
          item.title || slug
        )}
      </div>
      <div className="card-fields">
        {fields.map((field) => (
          <CardField key={field} field={field} slug={slug} item={item} live={live} />
        ))}
        <Flags flags={item.flags} />
      </div>
    </>
  );
}

function CardField({ field, slug, item, live }: Omit<FaceProps, "fields"> & { field: string }) {
  switch (field) {
    case "tags":
      return <Chips item={item} narrow={live?.narrow} />;
    case "progress": {
      const checked = checkedText(item);
      return (
        <>
          <Progress item={item} slug={slug} project={live?.project} />
          {checked && <span>{checked}</span>}
        </>
      );
    }
    case "curation": {
      if (item.needs.length === 0) return null;
      const requests = item.needs.length === 1 ? "1 request" : `${item.needs.length} requests`;
      if (!live) return <div className="requests">{requests}</div>;
      return (
        <Disclosure className="requests" label={requests}>
          <Requests needs={item.needs} project={live.project} />
        </Disclosure>
      );
    }
    default:
      return <SlotValues item={item} slot={field} narrow={live?.narrow} />;
  }
}

// Disclosure is something short that opens in place. pressing it never drags
// or opens the card it is on.
function Disclosure({ className, label, children }: { className: string; label: string; children: ReactNode }) {
  return (
    <details className={`disclosure ${className}`} onPointerDown={(e) => e.stopPropagation()}>
      <summary>{label}</summary>
      {children}
    </details>
  );
}

// Progress is where the item's plan stands. a current stage links to its
// file, given the project.
export function Progress({ item, slug, project }: { item: V2ItemSummary; slug: string; project?: string }) {
  const text = progressText(item.progress);
  const stage = item.progress?.stage;
  if (!text || !project || !stage) return text ? <span>{text}</span> : null;
  return (
    <a className="item-link" href={addressOf(docPath(project, slug, { tab: "plan", stage }))} onClick={followLink} draggable={false}>
      {text}
    </a>
  );
}

// Requests is everything an item asks of the operator, in full, each with a
// link to the file that asks.
export function Requests({ needs, project }: { needs: V2Need[]; project: string }) {
  return needs.map((n, i) => (
    <div key={i} className="need-line">
      <a
        className="item-link"
        href={addressOf(docPath(project, n.item, n.stage ? { tab: "plan", stage: n.stage } : { tab: "overview" }))}
        onClick={followLink}
        draggable={false}
      >
        {n.stage ?? needText(n)}
      </a>
      {n.stage && `: ${needText(n)}`}
    </div>
  ));
}

// Flags is a mark for each kind of flag, which opens on its reasons.
export function Flags({ flags }: { flags: V2Flag[] }) {
  if (flags.length === 0) return null;
  return (
    <div className="card-flags">
      {flagGroups(flags).map((g) => (
        <Disclosure key={g.kind} className={`flag flag-${g.kind}`} label={g.kind}>
          {g.reasons.map((reason, i) => (
            <div key={i}>{reason}</div>
          ))}
        </Disclosure>
      ))}
    </div>
  );
}

// Chips shows the tags as the board's label chips.
export function Chips({ item, narrow }: { item: V2ItemSummary; narrow?: Narrow }) {
  if (item.tags.length === 0) return null;
  return (
    <div className="card-tags">
      {sortedTags(item.tags).map((tag) => (
        <Pill key={tag} name="tag" value={tag} narrow={narrow} />
      ))}
    </div>
  );
}

// SlotValues is what an item holds in one of the project's slots, each value
// on its own.
function SlotValues({ item, slot, narrow }: { item: V2ItemSummary; slot: string; narrow?: Narrow }) {
  const values = (itemOf(item.slots, slot) ?? []).filter((value) => value.trim());
  return values.map((value, i) => <Pill key={i} name={slot} value={value} narrow={narrow} />);
}

// Pill is a tag or a slot's value that narrows the view it is in: a click
// keeps the items that carry it, an alt-click the ones that don't.
function Pill({ name, value, narrow }: { name: string; value: string; narrow?: Narrow }) {
  const look = name === "tag" ? { className: "tag-pill", style: labelColor(value) } : { className: "slot-value" };
  if (!narrow) return <span {...look}>{value}</span>;
  const onClick = (e: MouseEvent) => narrow(name, value, e.altKey);
  return (
    <span {...look} className={`${look.className} tag-click`} title={`filter by ${name}: ${value} (alt-click excludes)`} onClick={onClick}>
      {value}
    </span>
  );
}

// OrderStatus says what the shared order file is, when there is anything
// to say: unreadable, not written yet, or uncommitted in git.
function OrderStatus({ order }: { order: V2Order }) {
  const git = gitMarks(order.git);
  const absent = order.version === "absent";
  if (!order.error && !absent && git.length === 0) return null;
  return (
    <div className="order-status">
      <span className="meta-mono">.ranger/order.yaml</span>
      {order.error && <span className="order-error">cannot be read, so every lane runs by date: {order.error}</span>}
      {absent && <span>not written yet, so every lane runs by date</span>}
      {git.length > 0 && (
        <span className="git-mark" title="uncommitted in git">
          {git.join(" · ")}
        </span>
      )}
    </div>
  );
}

export function ItemLink({ project, slug, data }: { project: string; slug: string; data: V2Project }) {
  const item = itemOf(data.items, slug);
  if (!item) return <span className="meta-mono missing-target">{slug}</span>;
  return (
    <a className="item-link" href={addressOf(itemPath(project, slug))} onClick={followLink} draggable={false}>
      {item.title || slug}
    </a>
  );
}

// QueueView is the lanes as one table, whose rows can be picked to copy or to
// edit together. while the metadata form is open the view shows the queue the
// form opened on, with the draft's changes marked in the picked rows and a
// column for each edited field, and nothing else can move it.
export function QueueView({ shown: live, actions, narrow }: ViewProps) {
  const { shown: current, settle, active, at, dndProps } = useViewDrag("queue", live, actions);
  const [draft, setDraft] = useState<BatchDraft | null>(null);
  const editing = draft !== null;
  const shown = draft?.shown ?? current;
  const project = shown.project;
  const dragged = active ? itemOf(project.items, active) : undefined;
  const displayed = lanesFor(shown, "queue");
  const lanes = active ? project.queue : displayed;
  const pencil = useRef<HTMLButtonElement>(null);
  const picks = useQueuePicks(shown, displayed, editing, open, pencil);
  const batch = draft ? batchOf(draft) : undefined;
  const extra = draft ? draft.instructions.map(({ field }) => field.name).filter((name) => !shown.fields.includes(name)) : [];
  const table = extra.length > 0 ? { ...shown, fields: [...shown.fields, ...extra] } : shown;

  const holdDraft = actions.holdDraft;
  useEffect(() => {
    holdDraft(editing);
    return () => holdDraft(false);
  }, [editing, holdDraft]);
  // cancel gives the focus back to the pencil, so Escape again clears the picks.
  const cancelled = useRef(false);
  useEffect(() => {
    if (!editing && cancelled.current) pencil.current?.focus();
    cancelled.current = false;
  }, [editing]);

  function open() {
    const chosen = picks.selection.flatMap((slug) => {
      const item = itemOf(project.items, slug);
      return item ? [{ slug, item }] : [];
    });
    setDraft({ shown, picks: chosen, instructions: [] });
  }
  // a success keeps the rows, on the write's own project, until the filter
  // has answered for it, as a drop does.
  const answered = (outcome: V2Outcome, changed: number) => {
    setDraft(null);
    picks.clear();
    actions.apply(outcome, `${changed} ${changed === 1 ? "item" : "items"} updated`);
    if (outcome.kind === "ok") settle({ ...shown, project: outcome.project });
  };

  return (
    <>
      <OrderStatus order={project.order} />
      {draft && batch && (
        <BatchForm
          draft={draft}
          batch={batch}
          api={actions.api}
          onChange={(instructions) => setDraft({ ...draft, instructions })}
          onAnswer={(outcome) => answered(outcome, batch.changed)}
          onCancel={() => {
            cancelled.current = true;
            setDraft(null);
          }}
        />
      )}
      <DndContext measuring={{ droppable: { strategy: MeasuringStrategy.Always } }} {...dndProps}>
        <div className="v2-body" onKeyDown={(e) => {
          if (e.key === "Escape" && !active && !editing) picks.clear();
        }}>
          <table className={picks.controls || editing ? "v2-table queue-table picking" : "v2-table queue-table"}>
            <thead>
              <tr>
                <th>
                  {picks.headerBox}
                  {picks.controls || <span>item</span>}
                </th>
                {table.fields.map((field) => (
                  <th key={field}>{field}</th>
                ))}
              </tr>
            </thead>
            {lanes.map((lane) => (
              <QueueLane key={lane.state} lane={lane} shown={table} at={at} narrow={editing ? undefined : narrow} pick={picks.box} batch={batch} />
            ))}
          </table>
        </div>
        <DragOverlay>
          {active && dragged && (
            <div className={gitMarks(dragged.git).length > 0 ? "card card-overlay card-dirty" : "card card-overlay"}>
              <div className="card-title">{dragged.title || active}</div>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </>
  );
}

// Picking is what a row shows of the picks: its box, and the changes a batch
// previews on it. the view's values do not narrow it while there is a batch.
type Picking = { pick: (slug: string) => ReactNode; batch?: Batch; narrow?: Narrow };

function QueueLane({ lane, shown, at, narrow, pick, batch }: Omit<LaneProps, "narrow"> & Picking) {
  const ref = useLaneDrop(lane.state);
  const items = matchingItems(shown, lane);
  return (
    <tbody ref={ref}>
      <tr className="table-lane">
        <th colSpan={1 + shown.fields.length}>
          <div className="lane-title">
            <span>{lane.state} <span className="count">{tally(shown, items.length, lane.items.length)}</span></span>
          </div>
        </th>
      </tr>
      {items.map((slug) => (
        <QueueRow key={slug} slug={slug} shown={shown} at={at} narrow={narrow} pick={pick} batch={batch} />
      ))}
    </tbody>
  );
}

function QueueRow({ slug, shown, at, narrow, pick, batch }: Omit<ItemProps, "narrow"> & Picking) {
  const data = shown.project;
  const drag = useDragItem(slug, batch !== undefined);
  const item = itemOf(data.items, slug);
  if (!item) return null;
  const git = gitTitle(item);
  return (
    <tr
      ref={drag.ref}
      style={drag.style}
      {...drag.listeners}
      className={(git ? "queue-row row-dirty" : "queue-row") + dropClass(slug, at)}
      title={git}
    >
      <td>
        {pick(slug)}
        <ItemLink project={data.project} slug={slug} data={data} />
        {git && <span className="sr-only">{git}</span>}
        <Flags flags={item.flags} />
      </td>
      {shown.fields.map((field) => {
        const marks = batch?.previews.get(slug)?.get(field);
        return (
          <td key={field}>
            {marks ? <Marks field={field} marks={marks} /> : <RowField field={field} slug={slug} item={item} live={{ project: data.project, narrow }} />}
          </td>
        );
      })}
    </tr>
  );
}

function RowField({ field, slug, item, live }: { field: string; slug: string; item: V2ItemSummary; live: Live }) {
  switch (field) {
    case "tags":
      return <Chips item={item} narrow={live.narrow} />;
    case "progress": {
      const open = checklistText(item);
      const verdict = verdictText(item.progress);
      return (
        <>
          <Progress item={item} slug={slug} project={live.project} />
          {item.progress && open && " · "}
          {open}
          {verdict && <div className="verdict">{verdict}</div>}
        </>
      );
    }
    case "curation":
      return <Requests needs={item.needs} project={live.project} />;
    default:
      return (
        <div className="slot-values">
          <SlotValues item={item} slot={field} narrow={live.narrow} />
        </div>
      );
  }
}

export function NeedsView({ data }: { data: V2Project }) {
  if (data.needs.length === 0) return <div className="board-error dim">nothing needs you.</div>;
  return (
    <div className="v2-body">
      <table className="v2-table">
        <thead>
          <tr>
            <th>item</th>
            <th>stage</th>
            <th>needs you</th>
          </tr>
        </thead>
        <tbody>
          {data.needs.map((n, i) => (
            <tr key={i}>
              <td>
                <ItemLink project={data.project} slug={n.item} data={data} />
              </td>
              <td className="meta-mono">
                {n.stage && (
                  <a className="item-link" href={addressOf(docPath(data.project, n.item, { tab: "plan", stage: n.stage }))} onClick={followLink}>
                    {n.stage}
                  </a>
                )}
              </td>
              <td>{needText(n)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FlagsView({ data }: { data: V2Project }) {
  if (data.flags.length === 0) return <div className="board-error dim">no flags.</div>;
  return (
    <div className="v2-body">
      <table className="v2-table">
        <thead>
          <tr>
            <th>where</th>
            <th>flag</th>
            <th>why</th>
          </tr>
        </thead>
        <tbody>
          {data.flags.map((f, i) => (
            <tr key={i}>
              <td>
                {f.item ? (
                  <ItemLink project={data.project} slug={f.item} data={data} />
                ) : (
                  <span className="meta-mono">
                    .ranger/order.yaml line {f.line}
                  </span>
                )}
              </td>
              <td>
                <span className={`flag flag-${f.kind}`}>{f.kind}</span>
              </td>
              <td>{flagText(f)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
