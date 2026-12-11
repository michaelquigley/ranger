import { useEffect, useState } from "react";
import { routeFromPath, routePath } from "./route";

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
// project is an ordinary page load, which mounts that project afresh. a
// fragment-only link scrolls even when the fragment is already current.
export function navigate(href: string, mode: "push" | "replace" = "push"): void {
  const url = new URL(href, window.location.href);
  const from = routeFromPath(window.location.pathname);
  const to = routeFromPath(url.pathname);
  if (from?.project !== to?.project) {
    window.location.assign(url.href);
    return;
  }
  if (url.pathname === window.location.pathname && url.search === window.location.search) {
    if (!url.hash) return;
    if (url.hash !== window.location.hash) window.history.pushState(window.history.state, "", url.href);
    document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
    return;
  }
  const returnTo = from?.surface === "item" ? itemReturnUrl(from.project) : pathAndQuery();
  const state = to?.surface === "item" && returnTo ? { returnTo } : null;
  const target = url.pathname + url.search + url.hash;
  if (mode === "replace") window.history.replaceState(state, "", target);
  else window.history.pushState(state, "", target);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function pathAndQuery(): string {
  return window.location.pathname + window.location.search;
}

export function usePathAndQuery(): string {
  const [location, setLocation] = useState(pathAndQuery);
  useEffect(() => {
    const onPop = () => setLocation(pathAndQuery());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return location;
}

// followLink is an in-app anchor's click handler: a plain click
// navigates in place, and a modified or middle click keeps the
// browser's own behavior, such as a new tab.
export function followLink(e: React.MouseEvent<HTMLAnchorElement>): void {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigate(e.currentTarget.getAttribute("href") ?? "/");
}
