import { defaultUrlTransform } from "react-markdown";
import { itemPath } from "./route";
import { server } from "./where";

// relative urls in item bodies resolve against the current project's
// roadmap directory — the reading obsidian and github give them — via the
// server's read-only /roadmap/{project}/ route, under where.ts's server.
// absolute urls, root-relative paths, and fragments pass through
// untouched; react-markdown's default transform keeps its
// dangerous-protocol sanitization either way.
//
// containment is a resolved-path check, never a spelling scan: the
// candidate resolves through real URL semantics, and the result must sit
// under /roadmap/{project}/ or it renders inert — browsers normalize ../,
// backslash separators, and percent-encoded dot segments alike before the
// request ever leaves, which no route-side check can see.
export function makeRoadmapUrl(project: string): (url: string) => string {
  const prefix = `${server}roadmap/${project}/`;
  return resolveRelativeUrlWithinPrefix(prefix, prefix);
}

// resolveRelativeUrlWithinPrefix is makeRoadmapUrl's check with the two
// paths apart: a relative url resolves from dir, and the result must sit
// under prefix or it renders inert. absolute urls, rooted paths and
// fragments pass through unconfined, with the default sanitization.
function resolveRelativeUrlWithinPrefix(prefix: string, dir: string): (url: string) => string {
  const base = new URL(dir, "http://roadmap.invalid");
  return (url: string) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("/") || url.startsWith("#")) {
      return defaultUrlTransform(url);
    }
    let resolved: URL;
    try {
      resolved = new URL(url, base);
    } catch {
      return "";
    }
    if (resolved.origin !== base.origin || !resolved.pathname.startsWith(prefix)) {
      return "";
    }
    return defaultUrlTransform(resolved.pathname + resolved.search + resolved.hash);
  };
}

// makeFutureUrl is the v2 reading of the same rule. each rendered file
// resolves relative urls from its own directory under
// /future/{project}/ — dir is that directory relative to docs/future/,
// such as "{slug}/" or "{slug}/stages/", each segment encoded here since
// a directory name need not be URL-safe — and containment is the
// project's /future/ prefix. a link (not an image) that lands on an
// item's own markdown opens the item page instead of the raw file:
// index.md opens the page, and design.md, plan.md and a stage file open
// the page at that file's section. isItem says which directory names are
// items; anything else keeps its asset url.
export function makeFutureUrl(
  project: string,
  dir: string,
  isItem: (name: string) => boolean,
): (url: string, key?: string) => string {
  const prefix = `${server}future/${project}/`;
  const encodedDir = dir.split("/").map(encodeURIComponent).join("/");
  const confined = resolveRelativeUrlWithinPrefix(prefix, prefix + encodedDir);
  return (url: string, key?: string) => {
    const out = confined(url);
    if (key !== "href" || !out.startsWith(prefix)) return out;
    const at = new URL(out, "http://roadmap.invalid");
    const parts = at.pathname.slice(prefix.length).split("/");
    let name: string;
    try {
      name = decodeURIComponent(parts[0]);
    } catch {
      return out;
    }
    if (!isItem(name)) return out;
    const page = itemPath(project, name);
    const file = parts.slice(1).join("/");
    if (file === "" || file === "index.md") return page + at.hash;
    if (file === "design.md") return `${page}#design`;
    if (file === "plan.md") return `${page}#plan`;
    const stage = file.match(/^stages\/([^/]+)\.md$/);
    if (stage) return `${page}#${stageAnchor(decodeURIComponent(stage[1]))}`;
    return out;
  };
}

// stageAnchor is the item page's element id for a stage's section.
export function stageAnchor(name: string): string {
  return `stage-${name}`;
}
