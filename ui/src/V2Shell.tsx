import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { fetchProjects, makeV2Api, type Conflict, type ProjectIndex, type V2Api, type V2Outcome, type V2Project } from "./api";
import { CaptureModal } from "./CaptureModal";
import { useLiveClock } from "./clock";
import { CaptureIcon, RangerMark } from "./icons";
import { shownBy, tally, termFor, withTerm, type Shown } from "./expression";
import { describes, opening, whole, type Working } from "./foundation";
import { freshest } from "./live";
import { followLink, navigate, usePlace } from "./nav";
import { ProjectSelector } from "./ProjectSelector";
import { docIn, filterIn, routeFromPath, routePath, viewPath, type Route, type Surface } from "./route";
import type { ViewName } from "./v2drag";
import { ViewFilter } from "./V2Filter";
import { FlagsView, NeedsView, QueueView, RoadmapView, type Narrow } from "./V2Surfaces";
import { ItemPage } from "./V2ItemPage";
import { addressOf, embedded } from "./where";

// V2Actions is what a surface needs to write: the project-bound API and
// the shell's outcome path. drag and delete
// resolve every outcome through apply. capture keeps a validation
// refusal or collision in its modal and passes the rest. the item page's two editors
// pass it only a successful save; on a conflict or refusal the editor shows
// the message inline and keeps the draft open. the queue's metadata form keeps
// a refusal and passes the rest. done is what a success has to say for itself.
// holdDraft is an open editor saying so: a failed refresh then shows beside it
// instead of unmounting it, and the view's filter is left as it is.
export type V2Actions = {
  api: V2Api;
  apply: (outcome: V2Outcome, done?: string) => boolean;
  holdDraft: (held: boolean) => void;
};

// V2Shell carries a v2 project's surfaces and the operator's
// gestures on them. the surface is in the URL beside the project, and
// moving between surfaces is a history push, so nothing reloads and the
// back button walks them. the project payload and the index ride v1's
// quiet clock; an item page runs its own poll with the same interval and
// visibility rule, not in step with this one. every write is one of the
// API's v2 gestures, and its fresh project payload replaces the shell's.
// once the index has loaded, a failed index read keeps the last list in
// the selector and shows its error until a read succeeds; a failed project
// read replaces the surface, unless an editor is open, when the error shows
// above the surface and the draft stays mounted. embedded, the host has the
// project and the tab: no mark, no selector, no index and no title.
//
// the roadmap and the queue each have a filter, which is in the address. the
// reads carry it and the server answers it, so what a view shows, the fields
// it shows and the project come from one read. the shell remembers each view's filter
// while it is mounted, and the links between surfaces carry it. an address
// that names no filter gets the one remembered or, the first time, the view's
// default, and says so from then on.
export function V2Shell({ project }: { project: string }) {
  const api = useMemo(() => makeV2Api(project), [project]);
  const place = usePlace();
  const location = new URL(place.at, "http://route.invalid");
  const route: Route = routeFromPath(location.pathname) ?? { project, surface: "roadmap" };
  const view: ViewName | null = route.surface === "roadmap" || route.surface === "queue" ? route.surface : null;
  const written = view ? filterIn(location.search) : undefined;
  const working = useRef<Partial<Record<ViewName, Working>>>({});
  if (view && written !== undefined) working.current[view] = { text: written, foundation: place.foundation };
  const unopened = view !== null && written === undefined;
  const expression = written ?? "";
  // what a read asks for and what its answer has to match. a blank filter
  // needs no answer.
  const asked = useRef("");
  asked.current = expression.trim() ? expression : "";
  const [index, setIndex] = useState<ProjectIndex | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [data, setData] = useState<V2Project | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  // A poll already in flight must not overwrite a fresh mutation response,
  // or one that answered after it.
  const writes = useRef(0);
  const reads = useRef({ sent: 0, landed: 0 });
  // the last answer this view showed, kept in place while the text changes.
  const last = useRef<{ view: ViewName; shown: Shown } | null>(null);

  const refreshIndex = useCallback(() => {
    if (embedded()) return;
    fetchProjects().then(
      (idx) => {
        setIndex((prev) => freshest(prev, idx));
        setIndexError(null);
      },
      (err) => setIndexError(err instanceof Error ? err.message : String(err)),
    );
  }, []);

  const readProject = useCallback(async () => {
    const filter = asked.current;
    const version = writes.current;
    const turn = ++reads.current.sent;
    const late = () => version !== writes.current || filter !== asked.current || turn < reads.current.landed;
    try {
      const fresh = await api.fetchProject(filter);
      if (late()) return;
      reads.current.landed = turn;
      setData((prev) => freshest(prev, fresh));
      setLoadError(null);
    } catch (err) {
      if (late()) return;
      reads.current.landed = turn;
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, [api]);

  const reload = useCallback(async () => {
    refreshIndex();
    await readProject();
  }, [refreshIndex, readProject]);

  useEffect(refreshIndex, [refreshIndex]);
  const asking = asked.current;
  useEffect(() => {
    void readProject();
  }, [readProject, asking]);
  useLiveClock(reload);

  // the shared outcome path, as v1's: a fresh project replaces the
  // payload; a guard refusal means the page went stale, so it says so and
  // reloads; a refusal or a fault shows the outcome's message verbatim and
  // reloads, so nothing optimistic is left standing.
  const apply = useCallback(
    (outcome: V2Outcome, done?: string): boolean => {
      setDone(outcome.kind === "ok" && done ? done : null);
      switch (outcome.kind) {
        case "ok":
          writes.current++;
          last.current = null;
          setData(outcome.project);
          // a write answers with the project and no filter's matches.
          if (asked.current) void readProject();
          setLoadError(null);
          setNotice(null);
          refreshIndex();
          return true;
        case "conflict":
          setNotice(conflictNotice(outcome.conflict));
          void reload();
          return false;
        case "invalid":
        case "fault":
          setNotice(outcome.message);
          void reload();
          return false;
      }
    },
    [reload, readProject, refreshIndex],
  );
  const actions = useMemo(() => ({ api, apply, holdDraft: setDraftOpen }), [api, apply]);

  const now = useMemo(() => data && shownBy(data, expression), [data, expression]);
  useEffect(() => {
    if (!view) last.current = null;
    else if (now?.answered) last.current = { view, shown: now };
  }, [view, now]);
  const shown = now && !now.answered && last.current?.view === view ? last.current.shown : now;

  // before the first paint of a view with nothing in its address.
  useLayoutEffect(() => {
    if (!unopened || !data) return;
    const to = working.current[view] ?? opening(data.savedFilters, view);
    navigate(viewPath(project, view, to.text), "replace", to.foundation ?? null);
  });

  const foundation = describes(place.foundation, expression, data?.savedFilters) ? place.foundation : undefined;
  const goTo = (to: Working, mode: "push" | "replace" = "push") => {
    if (view) navigate(viewPath(project, view, to.text), mode, to.foundation ?? null);
  };
  const narrow: Narrow = (name, value, exclude) => {
    const term = (exclude ? "-" : "") + termFor(name, value);
    if (!foundation) return goTo({ text: withTerm(expression, term) });
    const narrower = { ...foundation, rest: withTerm(foundation.rest, term) };
    goTo({ text: whole(narrower), foundation: narrower });
  };
  // writing the saved filters changes no item, so the view keeps its matches
  // while they are read again.
  const applyFilters = (outcome: V2Outcome) =>
    apply(outcome.kind === "ok" ? { ...outcome, project: { ...outcome.project, filter: data?.filter } } : outcome);
  // a view that stands on a renamed filter follows it.
  const followRename = (from: string, to: string) => {
    for (const each of Object.values(working.current)) {
      if (each.foundation?.name === from) each.foundation = { ...each.foundation, name: to };
    }
    if (foundation?.name === from) goTo({ text: expression, foundation: { ...foundation, name: to } }, "replace");
  };

  useEffect(() => {
    if (!embedded()) document.title = `${project} — ranger`;
  }, [project]);

  if (!embedded() && !index && indexError) {
    return (
      <div className="fatal">
        <h1>ranger</h1>
        <p>{indexError}</p>
      </div>
    );
  }
  if (!embedded() && !index) {
    return <div className="fatal">loading…</div>;
  }

  return (
    <div className="app">
      <header className="v2-header">
        {!embedded() && (
          <span className="mark" title="ranger">
            <RangerMark />
          </span>
        )}
        {index && <ProjectSelector index={index} current={project} />}
        <SurfaceNav project={project} current={route.surface} working={working.current} data={data} />
        <CaptureIcon onClick={() => setCaptureOpen(true)} />
      </header>
      {notice && (
        <div className="notice" onClick={() => setNotice(null)}>
          {notice}
        </div>
      )}
      {done && (
        <div className="notice notice-done" role="status" onClick={() => setDone(null)}>
          {done}
        </div>
      )}
      {indexError && <div className="refresh-error">project list: {indexError}</div>}
      {loadError && data && draftOpen && <div className="refresh-error">{loadError}</div>}
      {view && (
        <ViewFilter
          key={view}
          view={view}
          held={draftOpen}
          working={{ text: expression, foundation }}
          goTo={goTo}
          saved={data?.savedFilters}
          filterApi={api}
          apply={applyFilters}
          onRenamed={followRename}
          terms={data?.terms ?? []}
          displayNames={[...(data?.fieldNames ?? []), ...(data?.laneOptions ?? [])]}
          count={shown ? tally(shown, shown.selected?.size ?? 0, Object.keys(shown.project.items).length) : ""}
          error={now?.answered ? now.project.filter?.error : undefined}
        />
      )}
      {/* Body keeps its place in the tree whether or not the error shows,
          so an open editor is never remounted by a failed refresh. */}
      {loadError && !(data && draftOpen) ? (
        <div className="board-error">
          <p>{loadError}</p>
        </div>
      ) : !data || !shown || unopened ? (
        <div className="board-error dim">loading…</div>
      ) : (
        <Body route={route} data={data} shown={shown} narrow={narrow} actions={actions} hash={place.hash} />
      )}
      {captureOpen && <CaptureModal capture={api.capture} onOutcome={apply} onClose={() => setCaptureOpen(false)} />}
    </div>
  );
}

function conflictNotice(conflict: Conflict): string {
  if (conflict.reason !== "slug_collision") {
    return `changed on disk — reloaded (${conflict.message})`;
  }
  return conflict.message;
}

type BodyProps = { route: Route; data: V2Project; shown: Shown; narrow: Narrow; actions: V2Actions; hash: string };

function Body({ route, data, shown, narrow, actions, hash }: BodyProps) {
  switch (route.surface) {
    case "roadmap":
      return <RoadmapView shown={shown} narrow={narrow} actions={actions} />;
    case "queue":
      return <QueueView shown={shown} narrow={narrow} actions={actions} />;
    case "needs":
      return <NeedsView data={data} />;
    case "flags":
      return <FlagsView data={data} />;
    case "item":
      return <ItemPage key={route.slug} actions={actions} slug={route.slug ?? ""} data={data} doc={docIn(hash)} />;
  }
}

const surfaces: { surface: Surface; label: string }[] = [
  { surface: "roadmap", label: "roadmap" },
  { surface: "queue", label: "queue" },
  { surface: "needs", label: "needs you" },
  { surface: "flags", label: "flags" },
];

type NavProps = {
  project: string;
  current: Surface;
  working: Partial<Record<ViewName, Working>>;
  data: V2Project | null;
};

function SurfaceNav({ project, current, working, data }: NavProps) {
  const count = (surface: Surface): number | null => {
    if (!data) return null;
    if (surface === "needs") return data.needs.length;
    if (surface === "flags") return data.flags.length;
    return null;
  };
  const workingOn = (surface: Surface) => (surface === "roadmap" || surface === "queue" ? working[surface] : undefined);
  const pathOf = (surface: Surface): string =>
    surface === "roadmap" || surface === "queue" ? viewPath(project, surface, working[surface]?.text) : routePath({ project, surface });
  return (
    <nav className="surface-nav">
      {surfaces.map(({ surface, label }) => {
        const n = count(surface);
        return (
          <a
            key={surface}
            href={addressOf(pathOf(surface))}
            className={surface === current ? "surface-link surface-current" : "surface-link"}
            aria-current={surface === current ? "page" : undefined}
            onClick={(e) => followLink(e, workingOn(surface)?.foundation ?? null)}
          >
            {label}
            {n !== null && <span className="count"> {n}</span>}
          </a>
        );
      })}
    </nav>
  );
}
