import createClient from "openapi-fetch";
import type { components, paths } from "./api/schema";
import { send, server } from "./where";

export type Board = components["schemas"]["board"];
export type Lane = components["schemas"]["lane"];
export type Card = components["schemas"]["card"];
export type State = components["schemas"]["state"];
export type Conflict = components["schemas"]["conflict"];
export type SavedFilter = components["schemas"]["savedFilter"];
export type ProjectIndex = components["schemas"]["projectIndex"];
export type ProjectStatus = components["schemas"]["projectStatus"];
export type V2Project = components["schemas"]["v2Project"];
export type V2FilterError = components["schemas"]["v2FilterError"];
export type V2SavedFilters = components["schemas"]["v2SavedFilters"];
export type V2View = components["schemas"]["v2View"];
export type V2Order = components["schemas"]["v2Order"];
export type V2Placement = components["schemas"]["v2Placement"];
export type V2Lane = components["schemas"]["v2Lane"];
export type V2State = components["schemas"]["v2State"];
export type V2ItemSummary = components["schemas"]["v2ItemSummary"];
export type V2Progress = components["schemas"]["v2Progress"];
export type V2Need = components["schemas"]["v2Need"];
export type V2Flag = components["schemas"]["v2Flag"];
export type V2GitMark = components["schemas"]["v2GitMark"];
export type V2Item = components["schemas"]["v2Item"];
export type V2Task = components["schemas"]["v2Task"];
export type V2Stage = components["schemas"]["v2Stage"];
export type V2DocumentDiagnostic = components["schemas"]["v2DocumentDiagnostic"];
export type V2FieldDiagnostic = components["schemas"]["v2FieldDiagnostic"];

// V2FieldEdits is a structured save's sparse body without its guard: an
// omitted field is untouched.
export type V2FieldEdits = Omit<
  NonNullable<paths["/projects/{project}/v2/items/{slug}/fields"]["patch"]["requestBody"]>["content"]["application/json"],
  "expectedHash"
>;

// V2MetadataItem is one item of a batch: its guard and what changes on it.
export type V2MetadataItem = NonNullable<
  paths["/projects/{project}/v2/metadata"]["patch"]["requestBody"]
>["content"]["application/json"]["items"][number];

// every API request goes through send: the browser's fetch standalone,
// the host's embedded.
export const client = createClient<paths>({ baseUrl: `${server}api/v1`, fetch: send });

// every mutation resolves to one of four outcomes the board knows how to
// handle: a fresh board (with the landing filename for the rename family),
// a typed conflict, a validation refusal, or a server fault whose message
// is surfaced verbatim.
export type Outcome = { kind: "ok"; board: Board; filename?: string } | Refused;

// Refused is every outcome that is not a success, shared by v1 and v2.
export type Refused =
  | { kind: "conflict"; conflict: Conflict }
  | { kind: "invalid"; message: string }
  | { kind: "fault"; message: string };

// V2Outcome is Outcome for a v2 gesture: the success carries the fresh
// project payload, and capture adds the slug the item landed under.
export type V2Outcome = { kind: "ok"; project: V2Project; slug?: string } | Refused;

function failure(status: number, error: unknown): Refused {
  const body = error as { reason?: string; message?: string } | undefined;
  if (status === 409 && body?.reason) {
    return { kind: "conflict", conflict: body as Conflict };
  }
  if (status === 400) {
    return { kind: "invalid", message: body?.message ?? "invalid request" };
  }
  return { kind: "fault", message: body?.message ?? `request failed (${status})` };
}

export type ItemDetail = {
  content: string;
  card: Card;
  hash: string;
};

// fetchProjects is the one unscoped call: the index the selector renders
// and the bare / consults for its redirect.
export async function fetchProjects(): Promise<ProjectIndex> {
  const { data, error, response } = await client.GET("/projects");
  if (data) return data;
  const body = error as { message?: string } | undefined;
  throw new Error(body?.message ?? `project index failed (${response.status})`);
}

// conventionForView picks the shell for an embedded view, which never
// reads the index, by asking the project alone. the v2 read answers a v2
// project with a 200 and refuses a v1 project with the 400 the contract
// defines as a convention mismatch. any other answer leaves the
// convention unknown and throws, as a rejected fetch does, so the view
// shows the failure and offers a retry rather than guess.
export async function conventionForView(project: string): Promise<number> {
  const { error, response } = await client.GET("/projects/{project}/v2/project", {
    params: { path: { project } },
  });
  if (response.status === 200) return 2;
  if (response.status === 400) return 1;
  const body = error as { message?: string } | undefined;
  throw new Error(body?.message ?? `project read failed (${response.status})`);
}

// makeApi binds every operation to one project — the one UI seam. call
// sites never thread the name; everything downstream keys off the URL's
// project through this binding.
export function makeApi(project: string) {
  return {
    project,

    async fetchBoard(): Promise<Board> {
      const { data, error, response } = await client.GET("/projects/{project}/board", {
        params: { path: { project } },
      });
      if (data) return data;
      const body = error as { message?: string } | undefined;
      throw new Error(body?.message ?? `board load failed (${response.status})`);
    },

    async fetchItem(filename: string): Promise<ItemDetail> {
      const { data, error, response } = await client.GET("/projects/{project}/items/{filename}", {
        params: { path: { project, filename } },
      });
      if (data) return data;
      const body = error as { message?: string } | undefined;
      throw new Error(body?.message ?? `item load failed (${response.status})`);
    },

    async search(q: string): Promise<string[]> {
      const { data, error, response } = await client.GET("/projects/{project}/search", {
        params: { path: { project }, query: { q } },
      });
      if (data) return data.filenames;
      const body = error as { message?: string } | undefined;
      throw new Error(body?.message ?? `search failed (${response.status})`);
    },

    async capture(title: string, body: string): Promise<Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/items", {
        params: { path: { project } },
        body: body ? { title, body } : { title },
      });
      if (data) return { kind: "ok", board: data.board, filename: data.filename };
      return failure(response.status, error);
    },

    async transition(
      filename: string,
      state: State,
      expectedHash: string,
      expectedOrderVersion: string,
      position?: number,
    ): Promise<Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/items/{filename}/state", {
        params: { path: { project, filename } },
        body: { state, expectedHash, expectedOrderVersion, ...(position !== undefined ? { position } : {}) },
      });
      if (data) return { kind: "ok", board: data };
      return failure(response.status, error);
    },

    async reorder(lane: State, filenames: string[], expectedVersion: string): Promise<Outcome> {
      const { data, error, response } = await client.PUT("/projects/{project}/order/{lane}", {
        params: { path: { project, lane } },
        body: { filenames, expectedVersion },
      });
      if (data) return { kind: "ok", board: data };
      return failure(response.status, error);
    },

    async saveFilters(filters: SavedFilter[], expectedVersion: string): Promise<Outcome> {
      const { data, error, response } = await client.PUT("/projects/{project}/filters", {
        params: { path: { project } },
        body: { filters, expectedVersion },
      });
      if (data) return { kind: "ok", board: data };
      return failure(response.status, error);
    },

    async saveContent(
      filename: string,
      content: string,
      expectedHash: string,
      expectedOrderVersion: string,
    ): Promise<Outcome> {
      const { data, error, response } = await client.PUT("/projects/{project}/items/{filename}/content", {
        params: { path: { project, filename } },
        body: { content, expectedHash, expectedOrderVersion },
      });
      if (data) return { kind: "ok", board: data };
      return failure(response.status, error);
    },

    async retitle(
      filename: string,
      title: string,
      expectedHash: string,
      expectedOrderVersion: string,
    ): Promise<Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/items/{filename}/retitle", {
        params: { path: { project, filename } },
        body: { title, expectedHash, expectedOrderVersion },
      });
      if (data) return { kind: "ok", board: data.board, filename: data.filename };
      return failure(response.status, error);
    },

    async deleteItem(filename: string, expectedHash: string, expectedOrderVersion: string): Promise<Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/items/{filename}/delete", {
        params: { path: { project, filename } },
        body: { expectedHash, expectedOrderVersion },
      });
      if (data) return { kind: "ok", board: data };
      return failure(response.status, error);
    },

    async renameToSlug(filename: string, expectedHash: string, expectedOrderVersion: string): Promise<Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/items/{filename}/rename-to-slug", {
        params: { path: { project, filename } },
        body: { expectedHash, expectedOrderVersion },
      });
      if (data) return { kind: "ok", board: data.board, filename: data.filename };
      return failure(response.status, error);
    },
  };
}

export type Api = ReturnType<typeof makeApi>;

// makeV2Api is makeApi's sibling for a v2 project: the two reads and the
// v2 gestures, bound to the project, plus the item files' text
// through the read-only /future/ route. that route sends no cache
// directive, so its text is fetched with the browser cache bypassed — a
// stage file can change while index.md does not, and a cached copy would
// show stale words as current. every write is one of the API's v2
// mutations; nothing here writes any other way.
export function makeV2Api(project: string) {
  return {
    project,

    // fetchProject reads the whole project, with the answer to a filter
    // beside it when one is asked.
    async fetchProject(filter: string): Promise<V2Project> {
      const { data, error, response } = await client.GET("/projects/{project}/v2/project", {
        params: { path: { project }, query: filter ? { filter } : {} },
      });
      if (data) return data;
      const body = error as { message?: string } | undefined;
      throw new Error(body?.message ?? `project load failed (${response.status})`);
    },

    async fetchItem(slug: string): Promise<V2Item> {
      const { data, error, response } = await client.GET("/projects/{project}/v2/items/{slug}", {
        params: { path: { project, slug } },
      });
      if (data) return data;
      const body = error as { message?: string } | undefined;
      throw new Error(body?.message ?? `item load failed (${response.status})`);
    },

    // fetchText reads one file under the item's directory; null when the
    // route has nothing to serve.
    async fetchText(slug: string, path: string): Promise<string | null> {
      const segments = [slug, ...path.split("/")].map(encodeURIComponent).join("/");
      const response = await send(new Request(`${server}future/${project}/${segments}`, { cache: "no-store" }));
      if (!response.ok) return null;
      return response.text();
    },

    async capture(title: string, body: string): Promise<V2Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/v2/items", {
        params: { path: { project } },
        body: body ? { title, body } : { title },
      });
      if (data) return { kind: "ok", project: data.project, slug: data.slug };
      return failure(response.status, error);
    },

    // setState writes the state, and with place also ranks the item beside
    // a neighbor in that lane, item first and order second.
    async setState(slug: string, state: V2State, expectedHash: string, place?: V2Placement): Promise<V2Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/v2/items/{slug}/state", {
        params: { path: { project, slug } },
        body: { state, expectedHash, ...(place ? { place } : {}) },
      });
      if (data) return { kind: "ok", project: data };
      return failure(response.status, error);
    },

    // place ranks the item beside a neighbor in the lane it is in.
    async place(slug: string, expectedHash: string, place: V2Placement): Promise<V2Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/v2/order/place", {
        params: { path: { project } },
        body: { slug, expectedHash, place },
      });
      if (data) return { kind: "ok", project: data };
      return failure(response.status, error);
    },

    async saveContent(slug: string, content: string, expectedHash: string): Promise<V2Outcome> {
      const { data, error, response } = await client.PUT("/projects/{project}/v2/items/{slug}/content", {
        params: { path: { project, slug } },
        body: { content, expectedHash },
      });
      if (data) return { kind: "ok", project: data };
      return failure(response.status, error);
    },

    // setTask checks or clears the prompt's task on a line of index.md.
    async setTask(slug: string, line: number, checked: boolean, expectedHash: string): Promise<V2Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/v2/items/{slug}/task", {
        params: { path: { project, slug } },
        body: { line, checked, expectedHash },
      });
      if (data) return { kind: "ok", project: data };
      return failure(response.status, error);
    },

    // patchFields is the structured save: only the fields named in edits,
    // under the hash the form opened with.
    async patchFields(slug: string, edits: V2FieldEdits, expectedHash: string): Promise<V2Outcome> {
      const { data, error, response } = await client.PATCH("/projects/{project}/v2/items/{slug}/fields", {
        params: { path: { project, slug } },
        body: { ...edits, expectedHash },
      });
      if (data) return { kind: "ok", project: data };
      return failure(response.status, error);
    },

    // patchMetadata is patchFields for several items at once, each under the
    // hash it was read with. an item with its guard alone is only checked.
    async patchMetadata(items: V2MetadataItem[]): Promise<V2Outcome> {
      const { data, error, response } = await client.PATCH("/projects/{project}/v2/metadata", {
        params: { path: { project } },
        body: { items },
      });
      if (data) return { kind: "ok", project: data };
      return failure(response.status, error);
    },

    // the saved filters are one file, and expectedVersion is its version.
    async saveFilter(name: string, expression: string, expectedVersion: string): Promise<V2Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/v2/filters", {
        params: { path: { project } },
        body: { name, expression, expectedVersion },
      });
      if (data) return { kind: "ok", project: data };
      return failure(response.status, error);
    },

    async renameFilter(name: string, to: string, expectedVersion: string): Promise<V2Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/v2/filters/rename", {
        params: { path: { project } },
        body: { name, to, expectedVersion },
      });
      if (data) return { kind: "ok", project: data };
      return failure(response.status, error);
    },

    async removeFilter(name: string, expectedVersion: string): Promise<V2Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/v2/filters/remove", {
        params: { path: { project } },
        body: { name, expectedVersion },
      });
      if (data) return { kind: "ok", project: data };
      return failure(response.status, error);
    },

    // setDefaultFilter chooses what a view opens on, everything without a name.
    async setDefaultFilter(view: V2View, name: string | undefined, expectedVersion: string): Promise<V2Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/v2/filters/default", {
        params: { path: { project } },
        body: { view, name, expectedVersion },
      });
      if (data) return { kind: "ok", project: data };
      return failure(response.status, error);
    },

    async deleteItem(slug: string, expectedHash: string, expectedOrderVersion: string): Promise<V2Outcome> {
      const { data, error, response } = await client.POST("/projects/{project}/v2/items/{slug}/delete", {
        params: { path: { project, slug } },
        body: { expectedHash, expectedOrderVersion },
      });
      if (data) return { kind: "ok", project: data };
      return failure(response.status, error);
    },
  };
}

export type V2Api = ReturnType<typeof makeV2Api>;
