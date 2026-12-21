import { useEffect, useState } from "react";
import { routeFromPath, routePath } from "./route";
import { addressOf, embedded, find, here, routeOf } from "./where";

// The entry belongs to this item visit. Back, Forward and reload restore
// its starting list, while a freshly opened item URL has no returnTo.
export function itemReturnUrl(project: string): string | undefined {
  const target = window.history.state?.returnTo;
  if (typeof target !== "string") return undefined;
  if (target.startsWith("/p/")) return target;
  // Older history entries stored the surface alone.
  if (target === "roadmap" || target === "queue" || target === "needs" || target === "flags") {
    return routePath({ project, surface: target });
  }
}

// in-app navigation without a router library: a push onto the history
// and a popstate the shell listens for, so the back button walks the
// surfaces. the shell is bound to one project, so a link into another
// project is an ordinary page load, which mounts that project afresh;
// embedded, where the host chooses the project, it goes nowhere, and so
// does any navigation while the address is the host's. a fragment-only
// link scrolls even when the fragment is already current. hrefs are
// routes, /p/{project}/...; where.ts puts them in the address.
export function navigate(href: string, mode: "push" | "replace" = "push"): void {
  const now = here();
  if (!now) return;
  const url = new URL(href, "http://route.invalid" + now.path + now.search);
  const from = routeFromPath(now.path);
  const to = routeFromPath(url.pathname);
  if (from?.project !== to?.project) {
    if (!embedded()) window.location.assign(url.pathname + url.search + url.hash);
    return;
  }
  if (url.pathname === now.path && url.search === now.search) {
    if (!url.hash) return;
    if (url.hash !== now.hash) window.history.pushState(window.history.state, "", addressOf(url.pathname + url.search + url.hash));
    find(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
    return;
  }
  const returnTo = from?.surface === "item" ? itemReturnUrl(from.project) : now.path + now.search;
  const state = to?.surface === "item" && returnTo ? { returnTo } : null;
  const target = addressOf(url.pathname + url.search + url.hash);
  if (mode === "replace") window.history.replaceState(state, "", target);
  else window.history.pushState(state, "", target);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

// usePathAndQuery is the route's path and query, which Back, Forward and
// navigate move. embedded, the host's own moves of the fragment leave it
// at Ranger's last route.
export function usePathAndQuery(): string {
  const read = (last: string) => {
    const now = here();
    return now ? now.path + now.search : last;
  };
  const [location, setLocation] = useState(() => read(""));
  useEffect(() => {
    const onMove = () => setLocation(read);
    window.addEventListener("popstate", onMove);
    window.addEventListener("hashchange", onMove);
    return () => {
      window.removeEventListener("popstate", onMove);
      window.removeEventListener("hashchange", onMove);
    };
  }, []);
  return location;
}

// followLink is an in-app anchor's click handler: a plain click
// navigates in place, and a modified or middle click keeps the
// browser's own behavior, such as a new tab.
export function followLink(e: React.MouseEvent<HTMLAnchorElement>): void {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const to = routeOf(e.currentTarget.href);
  if (to) navigate(to.path + to.search + to.hash);
}
