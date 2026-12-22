import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// each test gets a fresh where.ts, since an embedded mount's place is
// module state, and a window whose address the test sets.
let where: typeof import("./where");

function at(address: string) {
  vi.stubGlobal("window", { location: new URL(address) });
}

beforeEach(async () => {
  vi.resetModules();
  where = await import("./where");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function embedAs(project: string, prefix: string) {
  where.embed({ project, prefix, fetch: async () => new Response(), root: {} as ShadowRoot });
}

describe("standalone", () => {
  it("reads the route from the path and leaves hrefs as routes", () => {
    at("http://127.0.0.1:4114/p/alpha/queue?filter=lantern#top");
    expect(where.embedded()).toBe(false);
    expect(where.here()).toEqual({ path: "/p/alpha/queue", search: "?filter=lantern", hash: "#top" });
    expect(where.addressOf("/p/alpha/i/note")).toBe("/p/alpha/i/note");
    expect(where.routeOf("http://127.0.0.1:4114/p/alpha/i/note#plan")).toEqual({ path: "/p/alpha/i/note", search: "", hash: "#plan" });
  });

  it("serves from the origin's root", () => {
    expect(where.server).toBe("/");
  });
});

describe("embedded", () => {
  it("reads the route from the fragment after the prefix, with the project put back", () => {
    at("https://mega.test/?env=45#/r/42/queue?filter=tag%3A%22C%2B%2B+%26+%23review%22");
    embedAs("bravo", "#/r/42");
    expect(where.here()).toEqual({ path: "/p/bravo/queue", search: "?filter=tag%3A%22C%2B%2B+%26+%23review%22", hash: "" });
  });

  it("reads the bare prefix as the project's roadmap", () => {
    at("https://mega.test/#/r/42");
    embedAs("bravo", "#/r/42");
    expect(where.here()).toEqual({ path: "/p/bravo", search: "", hash: "" });
  });

  it("keeps a section fragment inside the route", () => {
    at("https://mega.test/#/r/42/i/note-25#stage-1");
    embedAs("bravo", "#/r/42");
    expect(where.here()).toEqual({ path: "/p/bravo/i/note-25", search: "", hash: "#stage-1" });
  });

  it("is nowhere while the fragment is the host's", () => {
    embedAs("bravo", "#/r/42");
    for (const address of ["https://mega.test/", "https://mega.test/#/c/7", "https://mega.test/#/r/421/i/note"]) {
      at(address);
      expect(where.here()).toBeNull();
    }
  });

  it("puts a route after the prefix on the page's own path and query", () => {
    at("https://mega.test/app?env=45#/c/7");
    embedAs("bravo", "#/r/42");
    expect(where.addressOf("/p/bravo")).toBe("/app?env=45#/r/42");
    expect(where.addressOf("/p/bravo/i/note%20one#stage-1")).toBe("/app?env=45#/r/42/i/note%20one#stage-1");
    expect(where.addressOf("/p/bravo/queue?filter=lantern")).toBe("/app?env=45#/r/42/queue?filter=lantern");
  });

  it("leaves a route into another project as it is", () => {
    at("https://mega.test/");
    embedAs("bravo", "#/r/42");
    expect(where.addressOf("/p/bravette/i/note")).toBe("/p/bravette/i/note");
    expect(where.routeOf("/p/bravette/i/note")).toBeNull();
  });

  it("reads back the route an address was made from", () => {
    at("https://mega.test/?env=45#/c/7");
    embedAs("bravo", "#/r/42");
    for (const route of ["/p/bravo", "/p/bravo/queue", "/p/bravo/i/note-25#plan", "/p/bravo/queue?filter=a+b", "/p/bravo?filter="]) {
      const back = where.routeOf("https://mega.test" + where.addressOf(route));
      expect(back && back.path + back.search + back.hash).toBe(route);
    }
  });
});
