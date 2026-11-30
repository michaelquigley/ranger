import type { V2ItemSummary, V2Project, V2View } from "./api";
import { labelColor, sortedTags } from "./labels";
import { followLink } from "./nav";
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

// the four list surfaces of a v2 project, read-only. each renders from
// the one project payload; nothing here writes.

export function RoadmapView({ data }: { data: V2Project }) {
  const view = data.roadmap;
  return (
    <>
      <ViewStatus name="roadmap" view={view} />
      {view.error ? (
        <ViewError name="roadmap" view={view} />
      ) : (
        <div className="board">
          {view.lanes.map((lane) => (
            <div className="lane" key={lane.state}>
              <h2>
                {lane.state} <span className="count">{lane.items.length}</span>
              </h2>
              <div className="cards">
                {lane.items.map((slug) => (
                  <V2Card key={slug} project={data.project} slug={slug} item={itemOf(data.items, slug)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function V2Card({ project, slug, item }: { project: string; slug: string; item: V2ItemSummary | undefined }) {
  if (!item) return null;
  const dirty = gitMarks(item.git).length > 0;
  return (
    <a className={dirty ? "card v2-card card-dirty" : "card v2-card"} href={itemPath(project, slug)} onClick={followLink}>
      <div className="card-title">{item.title || slug}</div>
      <Chips item={item} />
      <Marks item={item} />
    </a>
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
    <a className="item-link" href={itemPath(project, slug)} onClick={followLink}>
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

export function QueueView({ data }: { data: V2Project }) {
  const view = data.queue;
  return (
    <>
      <ViewStatus name="queue" view={view} />
      {view.error ? (
        <ViewError name="queue" view={view} />
      ) : (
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
            {occupiedLanes(view).map((lane) => (
              <tbody key={lane.state}>
                <tr className="table-lane">
                  <th colSpan={6}>
                    {lane.state} <span className="count">{lane.items.length}</span>
                  </th>
                </tr>
                {lane.items.map((slug) => (
                  <QueueRow key={slug} slug={slug} data={data} />
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </>
  );
}

function QueueRow({ slug, data }: { slug: string; data: V2Project }) {
  const item = itemOf(data.items, slug);
  if (!item) return null;
  const where = [progressText(item.progress), checklistText(item)].filter(Boolean).join(" · ");
  const verdict = verdictText(item.progress);
  const marks = { ...item, needs: [] };
  return (
    <tr className={gitMarks(item.git).length > 0 ? "row-dirty" : undefined}>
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
