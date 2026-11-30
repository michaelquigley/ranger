// the project lives in the URL — /p/{name} — so windows are independently
// addressable and bookmarkable, and multiple windows on different projects
// need no coordination. no router library: read the segment at load; the
// selector navigates. names are slug-shaped by the config grammar, so the
// project segment is taken verbatim, with no decoding rule. a v2 item
// segment is encoded; see route.ts.
export function projectFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/p\/([^/]+)/);
  return m ? m[1] : null;
}

// projectPath is projectFromPath's dual: switching projects is a
// navigation to this path, never a state mutation.
export function projectPath(name: string): string {
  return `/p/${name}`;
}
