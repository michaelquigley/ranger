// where is Ranger's view of its own place: the server its requests go
// to, how they get there, and where in the address its route lives.
//
// standalone, the route is the address's path, /p/{project}/..., and
// the server is the origin's root. embedded (embed.tsx), a host imports
// Ranger's module from a URL of its own choosing and gives it one
// project, a hash prefix and a fetch function. the server is then the
// path of the directory above the module's file, on the page's own
// origin, every API request and file text read goes through the host's
// fetch (images and attachment links the browser loads itself), and the
// route lives in the address's fragment after the prefix, with the
// project left out: #/r/{id}/i/{slug} while the host shows Ranger,
// anything else while it shows something of its own. one module
// instance serves one mount, which is why this state can live at module
// level: a host gives each project its own module URL.

// server is the path every request is under, ending in a slash: the
// directory above the chunk this module was built into. the standalone
// build's chunks are in /assets/ and the embedded build's in
// {base}/embed/, so it is / and {base}/ respectively.
export const server = serverOf(import.meta.url);

function serverOf(at: string): string {
  const url = new URL("../", at);
  return url.protocol === "http:" || url.protocol === "https:" ? url.pathname : "/";
}

// Fetch is the host's transport: a browser Request in, its Response out.
export type Fetch = (request: Request) => Promise<Response>;

type Place = {
  project: string;
  prefix: string;
  fetch: Fetch;
  // root is where Ranger's elements are, for an id lookup.
  root: ShadowRoot;
};

let place: Place | null = null;

// embed makes this module the embedded view of one project.
export function embed(at: Place): void {
  place = at;
}

export const embedded = (): boolean => place !== null;

// send carries Ranger's API requests and file text reads.
export function send(request: Request): Promise<Response> {
  return place ? place.fetch(request) : fetch(request);
}

// Here is a route as Ranger reads it: /p/{project}/..., with the query
// and the fragment within it.
export type Here = { path: string; search: string; hash: string };

// here is the current route, or null while the address is the host's.
export function here(): Here | null {
  return routeOf(window.location.href);
}

// routeOf is the route an address holds, the inverse of addressOf, or
// null when the address is not Ranger's.
export function routeOf(address: string): Here | null {
  const url = new URL(address, window.location.href);
  if (!place) return { path: url.pathname, search: url.search, hash: url.hash };
  const { prefix, project } = place;
  const fragment = url.hash;
  if (fragment !== prefix && !fragment.startsWith(prefix + "/") && !fragment.startsWith(prefix + "?")) return null;
  const rest = new URL(fragment.slice(prefix.length) || "/", "http://route.invalid");
  const path = rest.pathname === "/" ? `/p/${project}` : `/p/${project}${rest.pathname}`;
  return { path, search: rest.search, hash: rest.hash };
}

// addressOf is the address for a route: the route itself standalone,
// and embedded the page's own path and query with the route after the
// prefix, so the link opens the same place in another tab. a route into
// another project is left as it is; the host chooses the project.
export function addressOf(route: string): string {
  if (!place) return route;
  const url = new URL(route, "http://route.invalid");
  const own = `/p/${place.project}`;
  if (url.pathname !== own && !url.pathname.startsWith(own + "/")) return route;
  const rest = url.pathname.slice(own.length) + url.search + url.hash;
  return window.location.pathname + window.location.search + place.prefix + rest;
}

// shown is whether Ranger is on screen: the tab is visible and the
// address is Ranger's. a host shows something else by moving the
// fragment off the prefix.
export function shown(): boolean {
  return document.visibilityState === "visible" && here() !== null;
}

// find is one of Ranger's elements by id.
export function find(id: string): HTMLElement | null {
  return (place?.root ?? document).getElementById(id);
}
