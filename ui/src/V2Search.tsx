import { useMemo, useRef, useState, type FormEvent } from "react";
import type { SearchCriteria, V2Project } from "./api";
import { navigate } from "./nav";
import { routePath } from "./route";
import { filterOptions, searchCriteria, searchFilters, searchItems, searchableItems, searchPath } from "./search";
import { Chips, ItemLink } from "./V2Surfaces";
import type { V2Actions } from "./V2Shell";

const labels = { kind: "Kind", tag: "Tag", subsystem: "Subsystem", milestone: "Milestone" };

export function SearchPage({ data, query, actions }: { data: V2Project; query: string; actions: V2Actions }) {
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
        <div className="search-heading">
          <h2>Search</h2>
          <SaveSearch criteria={criteria} version={data.savedSearches.version} actions={actions} />
        </div>
        {data.savedSearches.error && <p className="local-notice" role="status">{data.savedSearches.error}</p>}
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

function SaveSearch({ criteria, version, actions }: { criteria: SearchCriteria; version?: string; actions: V2Actions }) {
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !version || !name?.trim()) return;
    setBusy(true);
    try {
      if (actions.apply(await actions.api.saveSearch(name.trim(), criteria, version))) setName(null);
    } catch (err) {
      actions.apply({ kind: "fault", message: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  if (name === null) {
    return version ? <button type="button" onClick={() => setName("")}>Save search</button> : null;
  }
  return (
    <form className="save-search-form" onSubmit={(event) => void save(event)}>
      <label htmlFor="saved-search-name">Search name</label>
      <input id="saved-search-name" autoFocus value={name} readOnly={busy} onChange={(event) => setName(event.currentTarget.value)} />
      <button type="submit" disabled={busy || !version || !name.trim()}>Save</button>
      <button type="button" disabled={busy} onClick={() => setName(null)}>Cancel</button>
    </form>
  );
}
