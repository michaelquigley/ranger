import { describe, expect, it } from "vitest";
import { makeFutureUrl, makeRoadmapUrl } from "./markdown";

describe("makeRoadmapUrl", () => {
  const transform = makeRoadmapUrl("a");

  it("resolves relative paths against the project's roadmap prefix", () => {
    expect(transform("images/pic.png")).toBe("/roadmap/a/images/pic.png");
  });

  it("strips a leading ./", () => {
    expect(transform("./images/pic.png")).toBe("/roadmap/a/images/pic.png");
  });

  it("keeps a traversal that stays inside the project", () => {
    expect(transform("images/../pic.png")).toBe("/roadmap/a/pic.png");
  });

  it("leaves absolute urls alone", () => {
    expect(transform("https://example.com/pic.png")).toBe("https://example.com/pic.png");
  });

  it("leaves root-relative paths and fragments alone", () => {
    expect(transform("/already/rooted.png")).toBe("/already/rooted.png");
    expect(transform("#section")).toBe("#section");
  });

  it("keeps the default dangerous-protocol sanitization", () => {
    expect(transform("javascript:alert(1)")).toBe("");
  });

  it("renders any spelling of a cross-project traversal inert", () => {
    // browsers normalize all three before the request ever leaves; the
    // resolved-path check must catch every spelling the same way.
    expect(transform("../b/images/x.png")).toBe("");
    expect(transform("..\\b\\images\\x.png")).toBe("");
    expect(transform("%2e%2e/b/images/x.png")).toBe("");
    expect(transform(".%2e/b/images/x.png")).toBe("");
  });

  it("renders a host-changing reference inert", () => {
    expect(transform("\\\\evil.example\\x.png")).toBe("");
  });
});

describe("makeFutureUrl", () => {
  const items = new Set(["score-calls", "fullscreen"]);
  const fromIndex = makeFutureUrl("a", "score-calls/", (n) => items.has(n));
  const fromStage = makeFutureUrl("a", "score-calls/stages/", (n) => items.has(n));

  it("resolves an image from the rendered file's own directory", () => {
    expect(fromIndex("sketch.png", "src")).toBe("/future/a/score-calls/sketch.png");
    expect(fromStage("sketch.png", "src")).toBe("/future/a/score-calls/stages/sketch.png");
  });

  it("opens the plan from a stage's link to ../plan.md", () => {
    expect(fromStage("../plan.md", "href")).toBe("/p/a/i/score-calls#plan");
  });

  it("opens another item's page from a link to its index.md", () => {
    expect(fromIndex("../fullscreen/index.md", "href")).toBe("/p/a/i/fullscreen");
    expect(fromIndex("../fullscreen/", "href")).toBe("/p/a/i/fullscreen");
    expect(fromIndex("../fullscreen/index.md#why", "href")).toBe("/p/a/i/fullscreen");
    expect(fromIndex("../fullscreen/index.md#plan", "href")).toBe("/p/a/i/fullscreen");
  });

  it("opens an item's design and stage sections", () => {
    expect(fromIndex("design.md", "href")).toBe("/p/a/i/score-calls#design");
    expect(fromIndex("stages/file-backed.md", "href")).toBe("/p/a/i/score-calls#stage-file-backed");
  });

  it("keeps the asset url for a directory that is not an item", () => {
    expect(fromIndex("../attachments/notes.txt", "href")).toBe("/future/a/attachments/notes.txt");
    expect(fromIndex("../attachments/index.md", "href")).toBe("/future/a/attachments/index.md");
  });

  it("keeps the asset url for any other file in an item", () => {
    expect(fromIndex("feedback.md", "href")).toBe("/future/a/score-calls/feedback.md");
  });

  it("an image never becomes a page link", () => {
    expect(fromIndex("../fullscreen/index.md", "src")).toBe("/future/a/fullscreen/index.md");
  });

  it("encodes the rendered file's directory, so a # in its name is not a fragment", () => {
    const odd = makeFutureUrl("a", "notes#draft/", () => false);
    expect(odd("sketch.png", "src")).toBe("/future/a/notes%23draft/sketch.png");
  });

  it("confines every spelling to the project", () => {
    expect(fromIndex("../../b/x.png", "src")).toBe("");
    expect(fromIndex("..\\..\\b\\x.png", "src")).toBe("");
    expect(fromIndex("%2e%2e/%2e%2e/b/x.png", "src")).toBe("");
    expect(fromStage("../../../b/x.md", "href")).toBe("");
  });

  it("leaves absolute urls, rooted paths and fragments alone", () => {
    expect(fromIndex("https://example.com/x", "href")).toBe("https://example.com/x");
    expect(fromIndex("/already/rooted", "href")).toBe("/already/rooted");
    expect(fromIndex("#section", "href")).toBe("#section");
    expect(fromIndex("javascript:alert(1)", "href")).toBe("");
  });
});
