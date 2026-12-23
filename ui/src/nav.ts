import { useEffect, useState } from "react";
import type { Foundation } from "./foundation";
import { routeFromPath, routePath } from "./route";
import { addressOf, embedded, here, routeOf } from "./where";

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
// does any navigation while the address is the host's. a fragment names one of
// an item's documents, and moving between them is one visit to the item, with
// the list it returns to. hrefs are routes, /p/{project}/...; where.ts puts them in the address.
//
// the entry also holds the saved filter the view it shows stands on. it is
// carried on unless it is given, null for none, so an item keeps the one its
// Save returns to. a view checks it against its own filter before using it.
export function navigate(href: string, mode: "push" | "replace" = "push", foundation?: Foundation | null): void {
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
    const moved = url.hash !== now.hash;
    if (foundation !== undefined) window.history.replaceState({ ...window.history.state, foundation }, "");
    if (moved) window.history.pushState(window.history.state, "", addressOf(url.pathname + url.search + url.hash));
    if (moved || foundation !== undefined) window.dispatchEvent(new PopStateEvent("popstate"));
    return;
  }
  const returnTo = from?.surface === "item" ? itemReturnUrl(from.project) : now.path + now.search;
  const state = {
    ...(to?.surface === "item" && returnTo ? { returnTo } : {}),
    foundation: foundation === undefined ? window.history.state?.foundation : foundation,
  };
  const target = addressOf(url.pathname + url.search + url.hash);
  if (mode === "replace") window.history.replaceState(state, "", target);
  else window.history.pushState(state, "", target);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

// Place is the route's path and query, and its fragment, which Back, Forward
// and navigate move, and the saved filter its history entry holds.
export type Place = { at: string; hash: string; foundation?: Foundation };

// usePlace follows the current route. embedded, the host's own moves of the
// fragment leave it at Ranger's last one.
export function usePlace(): Place {
  const read = (last: Place): Place => {
    const now = here();
    return now ? { at: now.path + now.search, hash: now.hash, foundation: window.history.state?.foundation ?? undefined } : last;
  };
  const [place, setPlace] = useState(() => read({ at: "", hash: "" }));
  useEffect(() => {
    const onMove = () => setPlace(read);
    window.addEventListener("popstate", onMove);
    window.addEventListener("hashchange", onMove);
    return () => {
      window.removeEventListener("popstate", onMove);
      window.removeEventListener("hashchange", onMove);
    };
  }, []);
  return place;
}

export function plainClick(e: React.MouseEvent): boolean {
  return !(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
}

// followLink is an in-app anchor's click handler: a plain click
// navigates in place, and a modified or middle click keeps the
// browser's own behavior, such as a new tab.
export function followLink(e: React.MouseEvent<HTMLAnchorElement>, foundation?: Foundation | null): void {
  if (!plainClick(e)) return;
  e.preventDefault();
  const to = routeOf(e.currentTarget.href);
  if (to) navigate(to.path + to.search + to.hash, "push", foundation);
}
