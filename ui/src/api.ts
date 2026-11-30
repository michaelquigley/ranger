import createClient from "openapi-fetch";
import type { components, paths } from "./api/schema";

export type Board = components["schemas"]["board"];
export type Lane = components["schemas"]["lane"];
export type Card = components["schemas"]["card"];
export type State = components["schemas"]["state"];
export type Conflict = components["schemas"]["conflict"];
export type SavedFilter = components["schemas"]["savedFilter"];
export type ProjectIndex = components["schemas"]["projectIndex"];
export type ProjectStatus = components["schemas"]["projectStatus"];
export type V2Project = components["schemas"]["v2Project"];
export type V2View = components["schemas"]["v2View"];
export type V2State = components["schemas"]["v2State"];
export type V2ItemSummary = components["schemas"]["v2ItemSummary"];
export type V2Progress = components["schemas"]["v2Progress"];
export type V2Need = components["schemas"]["v2Need"];
export type V2Flag = components["schemas"]["v2Flag"];
export type V2GitMark = components["schemas"]["v2GitMark"];
export type V2Item = components["schemas"]["v2Item"];
export type V2Link = components["schemas"]["v2Link"];
export type V2Stage = components["schemas"]["v2Stage"];

export const client = createClient<paths>({ baseUrl: "/api/v1" });

// every mutation resolves to one of four outcomes the board knows how to
// handle: a fresh board (with the landing filename for the rename family),
// a typed conflict, a validation refusal, or a server fault whose message
// is surfaced verbatim.
export type Outcome =
  | { kind: "ok"; board: Board; filename?: string }
  | { kind: "conflict"; conflict: Conflict }
  | { kind: "invalid"; message: string }
  | { kind: "fault"; message: string };

function failure(status: number, error: unknown): Outcome {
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

// makeV2Api is makeApi's sibling for a v2 project: the two reads, bound to
// the project, plus the item files' text through the read-only /future/
// route. that route sends no cache directive, so its text is fetched with
// the browser cache bypassed — a stage file can change while index.md
// does not, and a cached copy would show stale words as current.
export function makeV2Api(project: string) {
  return {
    project,

    async fetchProject(): Promise<V2Project> {
      const { data, error, response } = await client.GET("/projects/{project}/v2/project", {
        params: { path: { project } },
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
      const response = await fetch(`/future/${project}/${segments}`, { cache: "no-store" });
      if (!response.ok) return null;
      return response.text();
    },
  };
}

export type V2Api = ReturnType<typeof makeV2Api>;
