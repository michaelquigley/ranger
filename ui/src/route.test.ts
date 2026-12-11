import { describe, expect, it } from "vitest";
import { itemPath, routeFromPath, routePath } from "./route";

describe("routeFromPath", () => {
  it("reads the roadmap from the bare project path", () => {
    expect(routeFromPath("/p/baab")).toEqual({ project: "baab", surface: "roadmap" });
    expect(routeFromPath("/p/baab/")).toEqual({ project: "baab", surface: "roadmap" });
  });

  it("reads the queue, needs, flags and search surfaces", () => {
    expect(routeFromPath("/p/baab/queue")).toEqual({ project: "baab", surface: "queue" });
    expect(routeFromPath("/p/baab/needs/")).toEqual({ project: "baab", surface: "needs" });
    expect(routeFromPath("/p/baab/flags")).toEqual({ project: "baab", surface: "flags" });
    expect(routeFromPath("/p/baab/search")).toEqual({ project: "baab", surface: "search" });
  });

  it("reads an item page with its directory name", () => {
    expect(routeFromPath("/p/baab/i/score-calls")).toEqual({ project: "baab", surface: "item", slug: "score-calls" });
    expect(routeFromPath("/p/baab/i/odd%20name")).toEqual({ project: "baab", surface: "item", slug: "odd name" });
  });

  it("falls back to the roadmap for a path it does not know", () => {
    expect(routeFromPath("/p/baab/elsewhere")).toEqual({ project: "baab", surface: "roadmap" });
    expect(routeFromPath("/p/baab/i/")).toEqual({ project: "baab", surface: "roadmap" });
  });

  it("returns null when no project is in the URL", () => {
    expect(routeFromPath("/")).toBe(null);
    expect(routeFromPath("/p/")).toBe(null);
  });
});

describe("routePath", () => {
  it("is routeFromPath's dual", () => {
    for (const path of ["/p/baab", "/p/baab/queue", "/p/baab/needs", "/p/baab/flags", "/p/baab/search", "/p/baab/i/score-calls"]) {
      expect(routePath(routeFromPath(path)!)).toBe(path);
    }
  });

  it("encodes an item name that is not slug-shaped", () => {
    expect(itemPath("baab", "odd name")).toBe("/p/baab/i/odd%20name");
  });
});
