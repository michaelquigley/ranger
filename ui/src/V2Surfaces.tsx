import { DndContext, DragOverlay, MeasuringStrategy, closestCorners } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import type { V2ItemSummary, V2Lane, V2Project, V2View } from "./api";
import { ViewGlyph } from "./icons";
import { labelColor, sortedTags } from "./labels";
import { followLink } from "./nav";
import { addressOf } from "./where";
import { itemPath } from "./route";
import {
  checklistText,
  inView,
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
import { laneStrategy, useLaneDrop, useSortableItem, useViewDrag } from "./V2Drag";
import type { ViewName } from "./v2drag";
import type { V2Actions } from "./V2Shell";

// the four list surfaces of a v2 project. each renders from the one
// project payload. the roadmap and the queue take the operator's drag and
// the view control; Needs you and Flags only read.

export function RoadmapView({ data, actions }: { data: V2Project; actions: V2Actions }) {
  const { view, active, dndProps } = useViewDrag("roadmap", data, actions);
  const dragged = active ? itemOf(data.items, active) : undefined;
  return (
    <>
      <ViewStatus name="roadmap" view={data.roadmap} />
      {data.roadmap.error ? (
        <ViewError name="roadmap" view={data.roadmap} />
      ) : (
        <DndContext collisionDetection={closestCorners} {...dndProps}>
          <div className="board">
            {view.lanes.map((lane) => (
              <RoadmapLane key={lane.state} lane={lane} data={data} actions={actions} />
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
      )}
    </>
  );
}

function RoadmapLane({ lane, data, actions }: { lane: V2Lane; data: V2Project; actions: V2Actions }) {
  const ref = useLaneDrop(lane.state);
  return (
    <div className="lane" ref={ref}>
      <h2>
        {lane.state} <span className="count">{lane.items.length}</span>
      </h2>
      <SortableContext items={lane.items} strategy={laneStrategy(lane.state)}>
        <div className="cards">
          {lane.items.map((slug) => (
            <V2Card key={slug} slug={slug} data={data} actions={actions} />
          ))}
        </div>
      </SortableContext>
    </div>
  );
}

function V2Card({ slug, data, actions }: { slug: string; data: V2Project; actions: V2Actions }) {
  const sortable = useSortableItem(slug);
  const item = itemOf(data.items, slug);
  if (!item) return null;
  const dirty = gitMarks(item.git).length > 0;
  return (
    <a
      ref={sortable.ref}
      style={sortable.style}
      {...sortable.props}
      draggable={false}
      className={dirty ? "card v2-card card-dirty" : "card v2-card"}
      href={addressOf(itemPath(data.project, slug))}
      onClick={followLink}
    >
      <CardFace slug={slug} item={item} />
      <ViewToggles slug={slug} item={item} data={data} actions={actions} />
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

type ToggleProps = { slug: string; item: V2ItemSummary; data: V2Project; actions: V2Actions };

// viewMemberships is what the view control shows: each view, in its fixed
// order, with whether it lists the item. an Inbox item shows in both views
// whatever the files say, and an unreadable view has no version to guard a
// write with, so both read undefined and get no control.
function viewMemberships({ slug, item, data }: ToggleProps): { view: ViewName; member: boolean | undefined }[] {
  const views: ViewName[] = ["roadmap", "queue"];
  return views.map((view) => ({ view, member: inView(data[view], slug, item.state) }));
}

// toggleView takes the item's line out of a view that lists it, and adds
// one at the end of a view that does not.
async function toggleView({ slug, data, actions }: ToggleProps, view: ViewName, member: boolean) {
  const version = data[view].version ?? "";
  actions.apply(member ? await actions.api.remove(view, slug, version) : await actions.api.place(view, slug, {}, version));
}

// ViewToggles is the view control in words, on a card and the item page:
// one chip per view, "roadmap ×" for a view that lists the item and
// "+ queue" for one that does not.
export function ViewToggles(props: ToggleProps) {
  const chips = viewMemberships(props).filter((c): c is { view: ViewName; member: boolean } => c.member !== undefined);
  if (chips.length === 0) return null;
  return (
    <div className="view-toggles">
      {chips.map(({ view, member }) => (
        <span
          key={view}
          role="button"
          className={member ? "view-toggle view-in" : "view-toggle"}
          title={member ? `in the ${view}: take it out` : `not in the ${view}: add it at the end`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void toggleView(props, view, member);
          }}
        >
          {member ? `${view} ×` : `+ ${view}`}
        </span>
      ))}
    </div>
  );
}

// QueueToggles is the view control in a queue row: one glyph per view,
// filled when the view lists the item. each view keeps its slot when it
// has no control, so a lone glyph stays in its own place.
function QueueToggles(props: ToggleProps) {
  return (
    <div className="queue-toggles">
      {viewMemberships(props).map(({ view, member }) => (
        <span key={view} className="queue-toggle-slot">
          {member !== undefined && (
            <button
              type="button"
              className="queue-toggle"
              title={member ? `Remove from ${view}` : `Add to ${view}`}
              aria-label={view === "roadmap" ? "Roadmap" : "Queue"}
              aria-pressed={member}
              // the row drags from a pointer down anywhere in it but here.
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => void toggleView(props, view, member)}
            >
              <ViewGlyph view={view} filled={member} />
            </button>
          )}
        </span>
      ))}
    </div>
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

// ViewStatus says what the view file itself is, when there is anything to
// say: not written yet, or uncommitted in git.
function ViewStatus({ name, view }: { name: string; view: V2View }) {
  const git = gitMarks(view.git);
  if (view.version !== "absent" && git.length === 0) return null;
  return (
    <div className="view-status">
      <span className="meta-mono">.ranger/{name}.yaml</span>
      {view.version === "absent" && <span>not written yet</span>}
      {git.length > 0 && (
        <span className="git-mark" title="uncommitted in git">
          {git.join(" · ")}
        </span>
      )}
    </div>
  );
}

function ViewError({ name, view }: { name: string; view: V2View }) {
  return (
    <div className="board-error">
      <p>
        <span className="meta-mono">.ranger/{name}.yaml</span> cannot be read: {view.error}
      </p>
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
  const { view, active, dndProps } = useViewDrag("queue", data, actions);
  const dragged = active ? itemOf(data.items, active) : undefined;
  const lanes = active ? view.lanes : occupiedLanes(view);
  return (
    <>
      <ViewStatus name="queue" view={data.queue} />
      {data.queue.error ? (
        <ViewError name="queue" view={data.queue} />
      ) : (
        <DndContext
          collisionDetection={closestCorners}
          measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
          {...dndProps}
        >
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
                  <th>views</th>
                </tr>
              </thead>
              {lanes.map((lane) => (
                <QueueLane key={lane.state} lane={lane} data={data} actions={actions} />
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
      )}
    </>
  );
}

function QueueLane({ lane, data, actions }: { lane: V2Lane; data: V2Project; actions: V2Actions }) {
  const ref = useLaneDrop(lane.state);
  return (
    <tbody ref={ref}>
      <tr className="table-lane">
        <th colSpan={7}>
          {lane.state} <span className="count">{lane.items.length}</span>
        </th>
      </tr>
      <SortableContext items={lane.items} strategy={laneStrategy(lane.state)}>
        {lane.items.map((slug) => (
          <QueueRow key={slug} slug={slug} data={data} actions={actions} />
        ))}
      </SortableContext>
    </tbody>
  );
}

function QueueRow({ slug, data, actions }: { slug: string; data: V2Project; actions: V2Actions }) {
  const sortable = useSortableItem(slug);
  const item = itemOf(data.items, slug);
  if (!item) return null;
  const where = [progressText(item.progress), checklistText(item)].filter(Boolean).join(" · ");
  const verdict = verdictText(item.progress);
  const marks = { ...item, needs: [] };
  return (
    <tr
      ref={sortable.ref}
      style={sortable.style}
      {...sortable.props}
      className={gitMarks(item.git).length > 0 ? "queue-row row-dirty" : "queue-row"}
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
      <td className="queue-views">
        <QueueToggles slug={slug} item={item} data={data} actions={actions} />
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
                    .ranger/{f.view}.yaml line {f.line}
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
