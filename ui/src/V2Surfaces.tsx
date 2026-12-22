import { DndContext, DragOverlay, MeasuringStrategy } from "@dnd-kit/core";
import type { V2ItemSummary, V2Lane, V2Order, V2Project } from "./api";
import { labelColor, sortedTags } from "./labels";
import { followLink } from "./nav";
import { addressOf } from "./where";
import { itemPath } from "./route";
import {
  checklistText,
  isProjectQualified,
  flagGroups,
  flagText,
  gitMarks,
  itemOf,
  needText,
  occupiedLanes,
  progressText,
  verdictText,
} from "./v2";
import { useDragItem, useLaneDrop, useViewDrag } from "./V2Drag";
import type { Neighbor } from "./v2drag";
import type { V2Actions } from "./V2Shell";

// the four list surfaces of a v2 project. each renders from the one
// project payload. the roadmap and the queue show every item in the one
// shared order and take the operator's drag; Needs you and Flags only read.

export function RoadmapView({ data, actions }: { data: V2Project; actions: V2Actions }) {
  const { project, active, at, dndProps } = useViewDrag("roadmap", data, actions);
  const dragged = active ? itemOf(project.items, active) : undefined;
  return (
    <>
      <OrderStatus order={project.order} />
      <DndContext {...dndProps}>
        <div className="board">
          {project.roadmap.map((lane) => (
            <RoadmapLane key={lane.state} lane={lane} data={project} at={at} />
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

type LaneProps = { lane: V2Lane; data: V2Project; at?: Neighbor };
type ItemProps = { slug: string; data: V2Project; at?: Neighbor };

// dropClass marks the edge of the item a drop would land against.
function dropClass(slug: string, at: Neighbor | undefined): string {
  return at?.neighbor === slug ? ` drop-${at.side}` : "";
}

function RoadmapLane({ lane, data, at }: LaneProps) {
  const ref = useLaneDrop(lane.state);
  return (
    <div className="lane" ref={ref}>
      <h2>
        {lane.state} <span className="count">{lane.items.length}</span>
      </h2>
      <div className="cards">
        {lane.items.map((slug) => (
          <V2Card key={slug} slug={slug} data={data} at={at} />
        ))}
      </div>
    </div>
  );
}

function V2Card({ slug, data, at }: ItemProps) {
  const drag = useDragItem(slug);
  const item = itemOf(data.items, slug);
  if (!item) return null;
  const dirty = gitMarks(item.git).length > 0;
  return (
    <a
      ref={drag.ref}
      style={drag.style}
      {...drag.props}
      draggable={false}
      className={(dirty ? "card v2-card card-dirty" : "card v2-card") + dropClass(slug, at)}
      href={addressOf(itemPath(data.project, slug))}
      onClick={followLink}
    >
      <CardFace slug={slug} item={item} />
    </a>
  );
}

// CardFace is the card's presentation alone, shared by the card in its
// lane and the copy that follows the pointer.
function CardFace({ slug, item }: { slug: string; item: V2ItemSummary }) {
  return (
    <>
      <div className="card-title">{item.title || slug}</div>
      <Chips item={item} />
      <Marks item={item} />
    </>
  );
}

// Chips shows the kind, then the tags, as the board's label chips. a kind
// is a label: it changes what a card says and nothing else.
export function Chips({ item }: { item: V2ItemSummary }) {
  if (!item.kind && item.tags.length === 0) return null;
  return (
    <div className="card-tags">
      {item.kind && (
        <span className="tag-pill" style={labelColor(item.kind)}>
          {item.kind}
        </span>
      )}
      {sortedTags(item.tags).map((tag) => (
        <span key={tag} className="tag-pill" style={labelColor(tag)}>
          {tag}
        </span>
      ))}
    </div>
  );
}

// Marks is the item's glance: needs you, one flag badge per kind with
// every reason on hover, and what git reports.
export function Marks({ item }: { item: V2ItemSummary }) {
  const git = gitMarks(item.git);
  const flags = flagGroups(item.flags);
  if (item.needs.length === 0 && flags.length === 0 && git.length === 0) return null;
  return (
    <div className="card-flags">
      {item.needs.length > 0 && (
        <span className="mark-needs" title={item.needs.map((n) => (n.stage ? `${n.stage}: ` : "") + needText(n)).join("\n")}>
          needs you
        </span>
      )}
      {flags.map((g) => (
        <span key={g.kind} className={`flag flag-${g.kind}`} title={g.reasons.join("\n")}>
          {g.kind}
        </span>
      ))}
      {git.length > 0 && (
        <span className="git-mark" title="uncommitted in git">
          {git.join(" · ")}
        </span>
      )}
    </div>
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

// Target is one link target as written: a local item opens its page, a
// local name with no item is shown as missing, and a project:slug link is
// shown as written and never followed.
export function Target({ target, data }: { target: string; data: V2Project }) {
  if (isProjectQualified(target)) return <span className="meta-mono">{target}</span>;
  return <ItemLink project={data.project} slug={target} data={data} />;
}

// the queue leaves out a lane with no rows, except while a row is being
// dragged: then every lane shows, so an empty one can take the drop.
export function QueueView({ data, actions }: { data: V2Project; actions: V2Actions }) {
  const { project, active, at, dndProps } = useViewDrag("queue", data, actions);
  const dragged = active ? itemOf(project.items, active) : undefined;
  const lanes = active ? project.queue : occupiedLanes(project.queue);
  return (
    <>
      <OrderStatus order={project.order} />
      <DndContext measuring={{ droppable: { strategy: MeasuringStrategy.Always } }} {...dndProps}>
        <div className="v2-body">
          <table className="v2-table">
            <thead>
              <tr>
                <th>item</th>
                <th>kind</th>
                <th>where</th>
                <th>verdict</th>
                <th>requires / blocked on</th>
                <th>needs you</th>
              </tr>
            </thead>
            {lanes.map((lane) => (
              <QueueLane key={lane.state} lane={lane} data={project} at={at} />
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

function QueueLane({ lane, data, at }: LaneProps) {
  const ref = useLaneDrop(lane.state);
  return (
    <tbody ref={ref}>
      <tr className="table-lane">
        <th colSpan={6}>
          {lane.state} <span className="count">{lane.items.length}</span>
        </th>
      </tr>
      {lane.items.map((slug) => (
        <QueueRow key={slug} slug={slug} data={data} at={at} />
      ))}
    </tbody>
  );
}

function QueueRow({ slug, data, at }: ItemProps) {
  const drag = useDragItem(slug);
  const item = itemOf(data.items, slug);
  if (!item) return null;
  const where = [progressText(item.progress), checklistText(item)].filter(Boolean).join(" · ");
  const verdict = verdictText(item.progress);
  const marks = { ...item, needs: [] };
  return (
    <tr
      ref={drag.ref}
      style={drag.style}
      {...drag.props}
      className={(gitMarks(item.git).length > 0 ? "queue-row row-dirty" : "queue-row") + dropClass(slug, at)}
    >
      <td>
        <ItemLink project={data.project} slug={slug} data={data} />
        <Marks item={marks} />
      </td>
      <td>
        {item.kind && (
          <span className="tag-pill" style={labelColor(item.kind)}>
            {item.kind}
          </span>
        )}
      </td>
      <td>{where}</td>
      <td className="meta-mono">{verdict}</td>
      <td>
        <Relations label="requires" targets={item.requires} data={data} />
        <Relations label="blocked on" targets={item.blockedOn} data={data} />
      </td>
      <td>
        {item.needs.map((n, i) => (
          <div key={i} className="need-line">
            {n.stage && <span className="meta-mono">{n.stage}: </span>}
            {needText(n)}
          </div>
        ))}
      </td>
    </tr>
  );
}

function Relations({ label, targets, data }: { label: string; targets: string[]; data: V2Project }) {
  if (targets.length === 0) return null;
  return (
    <div className="relation-line">
      <span className="relation-label">{label}</span>
      {targets.map((t) => (
        <Target key={t} target={t} data={data} />
      ))}
    </div>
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
              <td className="meta-mono">{n.stage}</td>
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
