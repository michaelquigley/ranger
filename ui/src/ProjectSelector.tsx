import type { ProjectIndex } from "./api";
import { projectPath } from "./project";
import { selectorGroups } from "./selector";

// switching projects is a navigation, not a state mutation — everything
// downstream keys off the URL. unavailable projects stay listed, flagged
// with their diagnostic: explain, don't hide.
export function ProjectSelector({ index, current }: { index: ProjectIndex; current: string }) {
  return (
    <select
      className="project-selector"
      value={current}
      aria-label="project"
      onChange={(e) => window.location.assign(projectPath(e.target.value))}
    >
      {selectorGroups(index, current).map((g) => {
        const options = g.options.map((o) => (
          <option key={o.name} value={o.name} disabled={o.disabled} title={o.title ?? undefined}>
            {o.label}
          </option>
        ));
        return g.label === null ? options : <optgroup key={g.label} label={g.label}>{options}</optgroup>;
      })}
    </select>
  );
}
