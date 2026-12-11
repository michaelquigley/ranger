import { describe, expect, it } from "vitest";
import type { V2ItemSummary } from "./api";
import { filterOptions, searchCriteria, searchItems, searchableItems, searchPath } from "./search";

function item(title: string, over: Partial<V2ItemSummary> = {}): V2ItemSummary {
  return {
    title, hash: "", state: "pending", checklist: { open: 0, total: 0 },
    tags: [], includes: [], requires: [], blockedOn: [], needs: [], flags: [], ...over,
  };
}

describe("project search", () => {
  const items = searchableItems({
    items: {
      body: item("A quiet capture", { kind: "defect", tags: ["typed by hand"] }),
      split: item("Archive notes", { kind: "story", tags: ["typed by hand"] }),
      title: item("Zebra Archive"),
      miss: item("Archive notes for another project"),
    },
    search: {
      body: { body: "Preface. ".repeat(30) + "\nThe ARCHIVE names a **Zebra** here.", subsystems: ["ui/v2"], milestone: "beta+1" },
      split: { body: "Context for the Zebra.", subsystems: ["ui/v2"], milestone: "beta+1" },
      title: { body: "", subsystems: [] },
      miss: { body: "Look for another animal.", subsystems: [] },
    },
  });

  it("matches unordered terms within one item and puts title hits first", () => {
    for (const query of ["q=ZEBRA+archive", "q=archive++zebra"]) {
      const hits = searchItems(items, searchCriteria(query));
      expect(hits.map((hit) => hit.item.slug)).toEqual(["title", "split", "body"]);
      expect(hits[0].excerpt).toBeUndefined();
      expect(hits[1].excerpt).toEqual({ before: "Context for the ", match: "Zebra", after: "." });
      expect(hits[2].excerpt?.match).toBe("ARCHIVE");
      expect(hits[2].excerpt?.before.startsWith("…")).toBe(true);
    }
    expect(searchItems(items, searchCriteria("q=Zebra+animal"))).toEqual([]);
    expect(searchItems(items, searchCriteria("q=%2A%2Azebra%2A%2A")).map((hit) => hit.item.slug)).toEqual(["body"]);
  });

  it("combines text with the exact metadata values on items", () => {
    const criteria = searchCriteria("?kind=defect&tag=typed+by+hand&subsystem=ui%2Fv2&milestone=beta%2B1");
    expect(searchItems(items, criteria).map((hit) => hit.item.slug)).toEqual(["body"]);
    expect(searchItems(items, { ...criteria, q: "archive" })).toHaveLength(1);
    expect(searchItems(items, { ...criteria, q: "animal" })).toEqual([]);
    expect(filterOptions(items, "tag", "removed value")).toEqual(["removed value", "typed by hand"]);
    expect(filterOptions(items, "milestone", "")).toEqual(["beta+1"]);
    expect(searchCriteria(new URL(searchPath("trial", criteria), "http://localhost").search)).toEqual(criteria);
  });
});
