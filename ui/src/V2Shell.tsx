import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchProjects, makeV2Api, type ProjectIndex, type V2Project } from "./api";
import { useLiveClock } from "./clock";
import { RangerMark } from "./icons";
import { freshest } from "./live";
import { followLink, usePathname } from "./nav";
import { ProjectSelector } from "./ProjectSelector";
import { routeFromPath, routePath, type Route, type Surface } from "./route";
import { FlagsView, NeedsView, QueueView, RoadmapView } from "./V2Surfaces";
import { ItemPage } from "./V2ItemPage";

// V2Shell carries a v2 project's five surfaces, read-only. the surface is
// in the URL beside the project, and moving between surfaces is a history
// push, so nothing reloads and the back button walks them. the project
// payload and the index ride v1's quiet clock; an item page runs its own
// poll with the same interval and visibility rule, not in step with this
// one.
export function V2Shell({ project }: { project: string }) {
  const api = useMemo(() => makeV2Api(project), [project]);
  const pathname = usePathname();
  const route: Route = routeFromPath(pathname) ?? { project, surface: "roadmap" };
  const [index, setIndex] = useState<ProjectIndex | null>(null);
  const [indexFatal, setIndexFatal] = useState<string | null>(null);
  const [data, setData] = useState<V2Project | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    fetchProjects().then(
      (idx) => setIndex((prev) => freshest(prev, idx)),
      (err) => setIndexFatal(err instanceof Error ? err.message : String(err)),
    );
    try {
      const fresh = await api.fetchProject();
      setData((prev) => freshest(prev, fresh));
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, [api]);

  useEffect(() => {
    void reload();
  }, [reload]);
  useLiveClock(reload);

  useEffect(() => {
    document.title = `${project} — ranger`;
  }, [project]);

  if (indexFatal) {
    return (
      <div className="fatal">
        <h1>ranger</h1>
        <p>{indexFatal}</p>
      </div>
    );
  }
  if (!index) {
    return <div className="fatal">loading…</div>;
  }

  return (
    <div className="app">
      <header>
        <span className="mark" title="ranger">
          <RangerMark />
        </span>
        <ProjectSelector index={index} current={project} />
        <SurfaceNav project={project} current={route.surface} data={data} />
      </header>
      {loadError ? (
        <div className="board-error">
          <p>{loadError}</p>
        </div>
      ) : !data ? (
        <div className="board-error dim">loading…</div>
      ) : (
        <Body route={route} data={data} api={api} />
      )}
    </div>
  );
}

function Body({ route, data, api }: { route: Route; data: V2Project; api: ReturnType<typeof makeV2Api> }) {
  switch (route.surface) {
    case "roadmap":
      return <RoadmapView data={data} />;
    case "queue":
      return <QueueView data={data} />;
    case "needs":
      return <NeedsView data={data} />;
    case "flags":
      return <FlagsView data={data} />;
    case "item":
      return <ItemPage key={route.slug} api={api} slug={route.slug ?? ""} data={data} />;
  }
}

const surfaces: { surface: Surface; label: string }[] = [
  { surface: "roadmap", label: "roadmap" },
  { surface: "queue", label: "queue" },
  { surface: "needs", label: "needs you" },
  { surface: "flags", label: "flags" },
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
            href={routePath({ project, surface })}
            className={surface === current ? "surface-link surface-current" : "surface-link"}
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
