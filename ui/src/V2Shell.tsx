import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchProjects, makeV2Api, type Conflict, type ProjectIndex, type V2Api, type V2Outcome, type V2Project } from "./api";
import { CaptureModal } from "./CaptureModal";
import { useLiveClock } from "./clock";
import { CaptureIcon, RangerMark } from "./icons";
import { freshest } from "./live";
import { followLink, usePathAndQuery } from "./nav";
import { ProjectSelector } from "./ProjectSelector";
import { routeFromPath, routePath, type Route, type Surface } from "./route";
import { searchPath } from "./search";
import { FlagsView, NeedsView, QueueView, RoadmapView } from "./V2Surfaces";
import { ItemPage } from "./V2ItemPage";
import { SearchPage } from "./V2Search";
import { addressOf, embedded } from "./where";

// V2Actions is what a surface needs to write: the project-bound API and
// the shell's outcome path. drag, the view control, delete and saved
// searches resolve every outcome through apply. capture keeps a validation
// refusal or collision in its modal and passes the rest. the item page's two editors
// pass it only a successful save; on a conflict or refusal the editor shows
// the message inline and keeps the draft open. holdDraft is the item page
// saying an editor is open, so a failed refresh shows beside it instead of
// unmounting it.
export type V2Actions = {
  api: V2Api;
  apply: (outcome: V2Outcome) => boolean;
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
export function V2Shell({ project }: { project: string }) {
  const api = useMemo(() => makeV2Api(project), [project]);
  const location = new URL(usePathAndQuery(), "http://route.invalid");
  const route: Route = routeFromPath(location.pathname) ?? { project, surface: "roadmap" };
  const [index, setIndex] = useState<ProjectIndex | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [data, setData] = useState<V2Project | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  const [removingSearch, setRemovingSearch] = useState(false);
  // A poll already in flight must not overwrite a fresh mutation response.
  const writes = useRef(0);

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

  const reload = useCallback(async () => {
    const version = writes.current;
    refreshIndex();
    try {
      const fresh = await api.fetchProject();
      if (version !== writes.current) return;
      setData((prev) => freshest(prev, fresh));
      setLoadError(null);
    } catch (err) {
      if (version === writes.current) setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, [api, refreshIndex]);

  useEffect(() => {
    void reload();
  }, [reload]);
  useLiveClock(reload);

  // the shared outcome path, as v1's: a fresh project replaces the
  // payload; a guard refusal means the page went stale, so it says so and
  // reloads; a refusal or a fault shows the outcome's message verbatim and
  // reloads, so nothing optimistic is left standing.
  const apply = useCallback(
    (outcome: V2Outcome): boolean => {
      switch (outcome.kind) {
        case "ok":
          writes.current++;
          setData(outcome.project);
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
    [reload, refreshIndex],
  );
  const actions = useMemo(() => ({ api, apply, holdDraft: setDraftOpen }), [api, apply]);
  const searches = data?.savedSearches;

  const removeSearch = async (name: string) => {
    if (!searches?.version || removingSearch) return;
    setRemovingSearch(true);
    try {
      apply(await api.removeSearch(name, searches.version));
    } catch (err) {
      apply({ kind: "fault", message: err instanceof Error ? err.message : String(err) });
    } finally {
      setRemovingSearch(false);
    }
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
        <SurfaceNav project={project} current={route.surface} data={data} />
        <CaptureIcon onClick={() => setCaptureOpen(true)} />
        {searches && searches.entries.length > 0 && (
          <nav className="saved-search-nav" aria-label="Saved searches">
            {searches.entries.map(({ name, criteria }) => {
              const label = `Remove saved search ${name}`;
              return (
                <span key={name} className="saved-pill">
                  <a href={addressOf(searchPath(project, criteria))} onClick={followLink}>{name}</a>
                  <button
                    type="button"
                    className="saved-delete"
                    aria-label={label}
                    title={label}
                    disabled={removingSearch}
                    onClick={() => void removeSearch(name)}
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </nav>
        )}
      </header>
      {notice && (
        <div className="notice" onClick={() => setNotice(null)}>
          {notice}
        </div>
      )}
      {indexError && <div className="refresh-error">project list: {indexError}</div>}
      {loadError && data && draftOpen && <div className="refresh-error">{loadError}</div>}
      {/* Body keeps its place in the tree whether or not the error shows,
          so an open editor is never remounted by a failed refresh. */}
      {loadError && !(data && draftOpen) ? (
        <div className="board-error">
          <p>{loadError}</p>
        </div>
      ) : !data ? (
        <div className="board-error dim">loading…</div>
      ) : (
        <Body route={route} query={location.search} data={data} actions={actions} />
      )}
      {captureOpen && <CaptureModal capture={api.capture} onOutcome={apply} onClose={() => setCaptureOpen(false)} />}
    </div>
  );
}

function conflictNotice(conflict: Conflict): string {
  if (conflict.reason === "item_conflict" || conflict.reason === "view_conflict" || conflict.reason === "searches_conflict") {
    return `changed on disk — reloaded (${conflict.message})`;
  }
  return conflict.message;
}

function Body({ route, query, data, actions }: { route: Route; query: string; data: V2Project; actions: V2Actions }) {
  switch (route.surface) {
    case "roadmap":
      return <RoadmapView data={data} actions={actions} />;
    case "queue":
      return <QueueView data={data} actions={actions} />;
    case "needs":
      return <NeedsView data={data} />;
    case "flags":
      return <FlagsView data={data} />;
    case "search":
      return <SearchPage data={data} query={query} actions={actions} />;
    case "item":
      return <ItemPage key={route.slug} actions={actions} slug={route.slug ?? ""} data={data} />;
  }
}

const surfaces: { surface: Surface; label: string }[] = [
  { surface: "roadmap", label: "roadmap" },
  { surface: "queue", label: "queue" },
  { surface: "needs", label: "needs you" },
  { surface: "flags", label: "flags" },
  { surface: "search", label: "search" },
];

function SurfaceNav({ project, current, data }: { project: string; current: Surface; data: V2Project | null }) {
  const count = (surface: Surface): number | null => {
    if (!data) return null;
    if (surface === "needs") return data.needs.length;
    if (surface === "flags") return data.flags.length;
    return null;
  };
  return (
    <nav className="surface-nav">
      {surfaces.map(({ surface, label }) => {
        const n = count(surface);
        return (
          <a
            key={surface}
            href={addressOf(routePath({ project, surface }))}
            className={surface === current ? "surface-link surface-current" : "surface-link"}
            aria-current={surface === current ? "page" : undefined}
            onClick={followLink}
          >
            {label}
            {n !== null && <span className="count"> {n}</span>}
          </a>
        );
      })}
    </nav>
  );
}
