import { useEffect, useState } from "react";
import { projectFromPath } from "./project";

// in-app navigation without a router library: a push onto the history
// and a popstate the shell listens for, so the back button walks the
// surfaces. the shell is bound to one project, so a link into another
// project is an ordinary page load, which mounts that project afresh. a link on the current path only changes the fragment, and
// scrolls to it even when the fragment is already the current one.
export function navigate(href: string): void {
  const url = new URL(href, window.location.href);
  if (projectFromPath(url.pathname) !== projectFromPath(window.location.pathname)) {
    window.location.assign(url.href);
    return;
  }
  if (url.pathname === window.location.pathname) {
    if (!url.hash) return;
    if (url.hash !== window.location.hash) window.location.hash = url.hash;
    document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
    return;
  }
  window.history.pushState(null, "", url.pathname + url.search + url.hash);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function usePathname(): string {
  const [pathname, setPathname] = useState(window.location.pathname);
  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return pathname;
}

// followLink is an in-app anchor's click handler: a plain click
// navigates in place, and a modified or middle click keeps the
// browser's own behavior, such as a new tab.
export function followLink(e: React.MouseEvent<HTMLAnchorElement>): void {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigate(e.currentTarget.getAttribute("href") ?? "/");
}
