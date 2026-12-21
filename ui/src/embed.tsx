import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ProjectRoute } from "./App";
import { embed, type Fetch } from "./where";
import css from "./style.css?inline";

// the embedded entry: a host imports this module from the URL it serves
// one project's Ranger under, and mounts that project into an element of
// its own. Ranger attaches a shadow root there, adopts its stylesheet in
// it and renders with a React root of its own, so neither application's
// rules reach the other's elements; the host's palette and faces arrive
// by inheritance. its route lives in the address's fragment after
// hashPrefix, and fetch carries its API requests and file text reads;
// the browser loads images and attachment links itself. where.ts has the
// rest.

export type MountOptions = {
  // project is the Ranger project name the view shows.
  project: string;
  // hashPrefix is the fragment the host gives Ranger, "#" included, such
  // as "#/r/42", spelled as location.hash spells it.
  hashPrefix: string;
  fetch: Fetch;
};

export type View = { unmount(): void };

export async function mount(element: HTMLElement, { project, hashPrefix, fetch }: MountOptions): Promise<View> {
  const shadow = element.shadowRoot ?? element.attachShadow({ mode: "open" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  shadow.adoptedStyleSheets = [sheet];
  const container = document.createElement("div");
  container.className = "embedded";
  shadow.replaceChildren(container);
  embed({ project, prefix: hashPrefix, fetch, root: shadow });
  const root = createRoot(container);
  root.render(
    <StrictMode>
      <ProjectRoute project={project} />
    </StrictMode>,
  );
  return {
    unmount() {
      root.unmount();
      shadow.replaceChildren();
    },
  };
}
