import { DndContext, DragOverlay, MeasuringStrategy } from "@dnd-kit/core";
import type { MouseEvent, ReactNode } from "react";
import type { V2Flag, V2ItemSummary, V2Lane, V2Need, V2Order, V2Project } from "./api";
import { tableLanes, tally, visible, type Shown } from "./expression";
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
import { useDragItem, useLaneDrop, useViewDrag } from "./V2Drag";
import type { Neighbor } from "./v2drag";
import type { V2Actions } from "./V2Shell";

// the four list surfaces of a v2 project. each renders from the one
// project payload. the roadmap and the queue show the items their filter
// keeps, in the one shared order, and take the operator's drag; Needs you and
// Flags only read.

// Narrow adds a term to the view's filter, or with exclude its opposite.
export type Narrow = (name: string, value: string, exclude: boolean) => void;

type ViewProps = { shown: Shown; actions: V2Actions; narrow: Narrow };

export function RoadmapView({ shown: live, actions, narrow }: ViewProps) {
  const { shown, active, at, dndProps } = useViewDrag("roadmap", live, actions);
  const project = shown.project;
  const dragged = active ? itemOf(project.items, active) : undefined;
  return (
    <>
      <OrderStatus order={project.order} />
      <DndContext {...dndProps}>
        <div className="board">
          {project.roadmap.map((lane) => (
            <RoadmapLane key={lane.state} lane={lane} shown={shown} at={at} narrow={narrow} />
          ))}
        </div>
        <DragOverlay>
          {active && dragged && (
            <div className={gitMarks(dragged.git).length > 0 ? "card card-overlay card-dirty" : "card card-overlay"}>
              <CardFace slug={active} item={dragged} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </>
  );
}

type LaneProps = { lane: V2Lane; shown: Shown; at?: Neighbor; narrow: Narrow };
type ItemProps = { slug: string; data: V2Project; at?: Neighbor; narrow: Narrow };

// dropClass marks the edge of the item a drop would land against.
function dropClass(slug: string, at: Neighbor | undefined): string {
  return at?.neighbor === slug ? ` drop-${at.side}` : "";
}

function RoadmapLane({ lane, shown, at, narrow }: LaneProps) {
  const ref = useLaneDrop(lane.state);
  const items = visible(shown, lane);
  return (
    <div className="lane" ref={ref}>
      <h2>
        {lane.state} <span className="count">{tally(shown, items.length, lane.items.length)}</span>
      </h2>
      <div className="cards">
        {items.map((slug) => (
          <V2Card key={slug} slug={slug} data={shown.project} at={at} narrow={narrow} />
        ))}
      </div>
    </div>
  );
}

function gitTitle(item: V2ItemSummary): string | undefined {
  const marks = gitMarks(item.git);
  return marks.length ? `Git: ${marks.join(" · ")}` : undefined;
}

function V2Card({ slug, data, at, narrow }: ItemProps) {
  const drag = useDragItem(slug);
  const item = itemOf(data.items, slug);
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
      <CardFace slug={slug} item={item} live={{ project: data.project, narrow }} />
      {git && <span className="sr-only">{git}</span>}
    </div>
  );
}

// CardFace is the card's presentation alone, shared by the card in its
// lane and the copy that follows the pointer, which has nothing to press. the
// title's link covers the live card, and its other controls sit above that.
function CardFace({ slug, item, live }: { slug: string; item: V2ItemSummary; live?: { project: string; narrow: Narrow } }) {
  const checked = checkedText(item);
  const requests = item.needs.length === 1 ? "1 request" : `${item.needs.length} requests`;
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
      <Chips item={item} narrow={live?.narrow} />
      {(item.progress || checked) && (
        <div className="card-progress">
          <Progress item={item} slug={slug} project={live?.project} />
          {checked && <span>{checked}</span>}
        </div>
      )}
      {item.needs.length > 0 &&
        (live ? (
          <Disclosure className="requests" label={requests}>
            <Requests needs={item.needs} project={live.project} />
          </Disclosure>
        ) : (
          <div className="requests">{requests}</div>
        ))}
      <Flags flags={item.flags} />
    </>
  );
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

// Pill is a label that narrows the view it is in: a click keeps the items
// that carry it, an alt-click the ones that don't.
function Pill({ name, value, narrow }: { name: string; value: string; narrow?: Narrow }) {
  if (!narrow) {
    return (
      <span className="tag-pill" style={labelColor(value)}>
        {value}
      </span>
    );
  }
  const onClick = (e: MouseEvent) => {
    narrow(name, value, e.altKey);
  };
  return (
    <span className="tag-pill tag-click" style={labelColor(value)} title={`filter by ${value} (alt-click excludes)`} onClick={onClick}>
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

// the queue leaves out a lane with no rows, but for an Inbox whose captures
// are filtered out, except while a row is being dragged: then every lane
// shows, so an empty one can take the drop.
export function QueueView({ shown: live, actions, narrow }: ViewProps) {
  const { shown, active, at, dndProps } = useViewDrag("queue", live, actions);
  const project = shown.project;
  const dragged = active ? itemOf(project.items, active) : undefined;
  const lanes = active ? project.queue : tableLanes(shown);
  return (
    <>
      <OrderStatus order={project.order} />
      <DndContext measuring={{ droppable: { strategy: MeasuringStrategy.Always } }} {...dndProps}>
        <div className="v2-body">
          <table className="v2-table">
            <thead>
              <tr>
                <th>item</th>
                <th>tags</th>
                <th>progress</th>
                <th>curation</th>
              </tr>
            </thead>
            {lanes.map((lane) => (
              <QueueLane key={lane.state} lane={lane} shown={shown} at={at} narrow={narrow} />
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

function QueueLane({ lane, shown, at, narrow }: LaneProps) {
  const ref = useLaneDrop(lane.state);
  const items = visible(shown, lane);
  return (
    <tbody ref={ref}>
      <tr className="table-lane">
        <th colSpan={4}>
          {lane.state} <span className="count">{tally(shown, items.length, lane.items.length)}</span>
        </th>
      </tr>
      {items.map((slug) => (
        <QueueRow key={slug} slug={slug} data={shown.project} at={at} narrow={narrow} />
      ))}
    </tbody>
  );
}

function QueueRow({ slug, data, at, narrow }: ItemProps) {
  const drag = useDragItem(slug);
  const item = itemOf(data.items, slug);
  if (!item) return null;
  const open = checklistText(item);
  const verdict = verdictText(item.progress);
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
        <ItemLink project={data.project} slug={slug} data={data} />
        {git && <span className="sr-only">{git}</span>}
        <Flags flags={item.flags} />
      </td>
      <td>
        <Chips item={item} narrow={narrow} />
      </td>
      <td>
        <Progress item={item} slug={slug} project={data.project} />
        {item.progress && open && " · "}
        {open}
        {verdict && <div className="verdict">{verdict}</div>}
      </td>
      <td>
        <Requests needs={item.needs} project={data.project} />
      </td>
    </tr>
  );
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
