import type { V2Project } from "./api";
import { routePath } from "./route";

export const searchFilters = ["kind", "tag", "subsystem", "milestone"] as const;
type SearchFilter = (typeof searchFilters)[number];
type Criteria = Record<"q" | SearchFilter, string>;

export function searchCriteria(query: string): Criteria {
  const params = new URLSearchParams(query);
  return {
    q: params.get("q") ?? "",
    kind: params.get("kind") ?? "",
    tag: params.get("tag") ?? "",
    subsystem: params.get("subsystem") ?? "",
    milestone: params.get("milestone") ?? "",
  };
}

export function searchPath(project: string, criteria: Criteria): string {
  const params = new URLSearchParams();
  for (const field of ["q", ...searchFilters] as const) {
    if (criteria[field]) params.set(field, criteria[field]);
  }
  const path = routePath({ project, surface: "search" });
  return params.size ? `${path}?${params}` : path;
}

type SearchItem = {
  slug: string;
  title: string;
  body: string;
  values: Record<SearchFilter, string[]>;
};

export function searchableItems(data: Pick<V2Project, "items" | "search">): SearchItem[] {
  return Object.entries(data.items).map(([slug, item]) => {
    const fields = data.search[slug];
    return {
      slug,
      title: item.title,
      body: fields.body.replace(/\s+/g, " ").trim(),
      values: {
        kind: item.kind ? [item.kind] : [],
        tag: item.tags,
        subsystem: fields.subsystems,
        milestone: fields.milestone ? [fields.milestone] : [],
      },
    };
  });
}

export function filterOptions(items: SearchItem[], filter: SearchFilter, selected: string): string[] {
  const options = new Set(items.flatMap((item) => item.values[filter]));
  // A mutation can remove the last use of the value named in the URL.
  if (selected) options.add(selected);
  options.delete("");
  return [...options].sort((a, b) => a.localeCompare(b));
}

type Excerpt = { before: string; match: string; after: string };
type Hit = { item: SearchItem; titleRank: number; excerpt?: Excerpt };

export function searchItems(items: SearchItem[], criteria: Criteria): Hit[] {
  const words = [...new Set(criteria.q.match(/\S+/g) ?? [])];
  const terms = words.map((word) => new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "iu"));
  const hits: Hit[] = [];
  for (const item of items) {
    if (!searchFilters.every((filter) => !criteria[filter] || item.values[filter].includes(criteria[filter]))) continue;

    const bodyTerms = terms.filter((term) => !term.test(item.title));
    const bodyMatches = bodyTerms.map((term) => term.exec(item.body));
    if (bodyMatches.some((match) => !match)) continue;

    const titleRank = bodyTerms.length === 0 ? 2 : bodyTerms.length < terms.length ? 1 : 0;
    const hit: Hit = { item, titleRank };
    const first = bodyMatches.reduce<RegExpExecArray | null>((first, match) => {
      return match && (!first || match.index < first.index) ? match : first;
    }, null);
    if (first) hit.excerpt = excerptAround(item.body, first.index, first[0].length);
    hits.push(hit);
  }
  return hits.sort((a, b) =>
    b.titleRank - a.titleRank ||
    (a.item.title || a.item.slug).localeCompare(b.item.title || b.item.slug) ||
    a.item.slug.localeCompare(b.item.slug),
  );
}

function excerptAround(body: string, index: number, length: number): Excerpt {
  const matchEnd = index + Math.min(length, 64);
  const left = Math.max(0, index - 54);
  const right = Math.min(body.length, left + 160);
  const nextSpace = body.indexOf(" ", left);
  const prevSpace = body.lastIndexOf(" ", right);
  const start = left > 0 && nextSpace >= left && nextSpace < index ? nextSpace + 1 : left;
  const end = right < body.length && prevSpace >= matchEnd ? prevSpace : right;
  return {
    before: (start > 0 ? "… " : "") + body.slice(start, index).trimStart(),
    match: body.slice(index, matchEnd),
    after: body.slice(matchEnd, end).trimEnd() + (end < body.length ? "…" : ""),
  };
}
