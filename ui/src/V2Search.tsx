import { useMemo, useRef } from "react";
import type { V2Project } from "./api";
import { navigate } from "./nav";
import { routePath } from "./route";
import { filterOptions, searchCriteria, searchFilters, searchItems, searchableItems, searchPath } from "./search";
import { Chips, ItemLink } from "./V2Surfaces";

const labels = { kind: "Kind", tag: "Tag", subsystem: "Subsystem", milestone: "Milestone" };

export function SearchPage({ data, query }: { data: V2Project; query: string }) {
  const criteria = searchCriteria(query);
  const items = useMemo(() => searchableItems(data), [data]);
  const hits = searchItems(items, criteria);
  const textEdit = useRef<string | null>(null);

  const changeText = (q: string) => {
    const href = searchPath(data.project, { ...criteria, q });
    const current = routePath({ project: data.project, surface: "search" }) + query;
    // One history step per continuous edit keeps Back useful while typing.
    navigate(href, textEdit.current === current ? "replace" : "push");
    textEdit.current = href;
  };

  return (
    <main className="v2-body">
      <div className="project-search">
        <h2>Search</h2>
        <div className="search-controls">
          <label htmlFor="project-search-words">Words in title or body</label>
          <input
            id="project-search-words"
            type="search"
            value={criteria.q}
            onChange={(event) => changeText(event.currentTarget.value)}
            onBlur={() => { textEdit.current = null; }}
          />
          <div className="search-filters">
            {searchFilters.map((filter) => (
              <div key={filter}>
                <label htmlFor={`project-search-${filter}`}>{labels[filter]}</label>
                <select
                  id={`project-search-${filter}`}
                  value={criteria[filter]}
                  onChange={(event) => navigate(searchPath(data.project, { ...criteria, [filter]: event.currentTarget.value }))}
                >
                  <option value="">Any</option>
                  {filterOptions(items, filter, criteria[filter]).map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
        <p className="search-count" role="status">
          {hits.length === 0 ? "No matching items" : `${hits.length} ${hits.length === 1 ? "item" : "items"}`}
        </p>
        <ul className="search-results" aria-label="Search results">
          {hits.map(({ item, excerpt }) => (
            <li key={item.slug}>
              <ItemLink project={data.project} slug={item.slug} data={data} />
              <Chips item={data.items[item.slug]} />
              {excerpt && <p>{excerpt.before}<mark>{excerpt.match}</mark>{excerpt.after}</p>}
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
