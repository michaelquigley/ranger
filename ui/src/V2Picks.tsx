import { useRef, useState, type RefObject } from "react";
import type { V2Lane } from "./api";
import { matchingItems, type Shown } from "./expression";
import { itemOf } from "./v2";

// The clipboard is for another reader of this checkout. No host, project
// address or assumption about which machine is running the reader.
export function formatPickedItem(slug: string, title: string, markdown: boolean): string {
  if (!markdown) return `docs/future/${slug}/`;
  const label = (title || slug).replace(/[\r\n]+/g, " ").replace(/[\\[\]]/g, "\\$&");
  const name = encodeURIComponent(slug).replace(/\(/g, "%28").replace(/\)/g, "%29");
  return `- [${label}](docs/future/${name}/index.md)`;
}

// useQueuePicks is the picked rows and what can be done with them. editing is
// the metadata form open over them, which shows the count itself and leaves
// the picks alone.
export function useQueuePicks(
  shown: Shown,
  lanes: V2Lane[],
  editing: boolean,
  onEdit: () => void,
  pencil: RefObject<HTMLButtonElement | null>,
) {
  const [picked, setPicked] = useState(() => new Set<string>());
  const anchor = useRef("");
  const [failed, setFailed] = useState(false);
  const order = lanes.flatMap((lane) => matchingItems(shown, lane));
  const selection = order.filter((slug) => picked.has(slug));
  // A filter or a fresh project read can take a picked row out of view.
  if (selection.length < picked.size) setPicked(new Set(selection));

  function replace(slugs: string[]) {
    setPicked(new Set(slugs));
    anchor.current = "";
    setFailed(false);
  }
  const clear = () => replace([]);

  function toggle(slug: string, extend: boolean) {
    setFailed(false);
    const next = new Set(picked);
    const start = order.indexOf(anchor.current);
    if (extend && picked.has(anchor.current) && start >= 0) {
      const end = order.indexOf(slug);
      for (const name of order.slice(Math.min(start, end), Math.max(start, end) + 1)) next.add(name);
    } else {
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      anchor.current = next.has(slug) ? slug : "";
    }
    setPicked(next);
  }

  const title = (slug: string) => itemOf(shown.project.items, slug)?.title || slug;
  async function copy(markdown: boolean) {
    const text = selection.map((slug) => formatPickedItem(slug, title(slug), markdown)).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      clear();
    } catch {
      setFailed(true);
    }
  }

  const all = order.length > 0 && selection.length === order.length;
  const headerBox = (
    <input
      className="queue-pick-all"
      type="checkbox"
      aria-label="Select all visible items"
      title="Select all visible items"
      checked={all}
      ref={(box) => {
        if (box) box.indeterminate = selection.length > 0 && !all;
      }}
      disabled={editing || order.length === 0}
      onChange={() => replace(all ? [] : order)}
    />
  );

  const box = (slug: string) => (
    <input
      className="queue-pick"
      type="checkbox"
      aria-label={`pick ${title(slug)}`}
      checked={picked.has(slug)}
      readOnly
      disabled={editing}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => toggle(slug, e.shiftKey)}
    />
  );

  const controls = !editing && selection.length > 0 && (
    <div className="pick-controls">
      <span role="status">{failed ? "copy failed" : `${selection.length} selected`}</span>
      <button type="button" title="Copy as markdown" aria-label="Copy as markdown" onClick={() => void copy(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 7-5 5 5 5m8-10 5 5-5 5" /></svg>
      </button>
      <button type="button" title="Copy as plain text" aria-label="Copy as plain text" onClick={() => void copy(false)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h18M3 12h18M3 17h12" /></svg>
      </button>
      <button ref={pencil} type="button" title="Edit metadata" aria-label="Edit metadata" onClick={onEdit}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-5L16 4l4 4L9 19zM13 7l4 4" /></svg>
      </button>
      <button type="button" onClick={clear}>cancel</button>
    </div>
  );
  return { selection, headerBox, box, controls, clear };
}
