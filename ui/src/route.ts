// a v2 project's surface lives in the URL beside its name, with no router
// library: /p/{name} is the roadmap, then /p/{name}/queue,
// /p/{name}/needs, /p/{name}/flags, /p/{name}/search and /p/{name}/i/{slug}. the project
// segment is taken verbatim, as v1 takes it; the item segment is the
// item's directory name, encoded because a hand-made directory need not
// be slug-shaped.
export type Surface = "roadmap" | "queue" | "needs" | "flags" | "search" | "item";

export type Route = {
  project: string;
  surface: Surface;
  slug?: string;
};

export function routeFromPath(pathname: string): Route | null {
  const m = pathname.match(/^\/p\/([^/]+)\/?(.*)$/);
  if (!m) return null;
  const project = m[1];
  const rest = m[2].replace(/\/$/, "");
  if (rest === "queue" || rest === "needs" || rest === "flags" || rest === "search") {
    return { project, surface: rest };
  }
  const item = rest.match(/^i\/([^/]+)$/);
  if (item) {
    try {
      return { project, surface: "item", slug: decodeURIComponent(item[1]) };
    } catch {
      return { project, surface: "item", slug: item[1] };
    }
  }
  return { project, surface: "roadmap" };
}

export function routePath(route: Route): string {
  const base = `/p/${route.project}`;
  switch (route.surface) {
    case "roadmap":
      return base;
    case "item":
      return `${base}/i/${encodeURIComponent(route.slug ?? "")}`;
    default:
      return `${base}/${route.surface}`;
  }
}

export function itemPath(project: string, slug: string): string {
  return routePath({ project, surface: "item", slug });
}
