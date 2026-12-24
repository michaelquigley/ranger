import { expect, it } from "vitest";
import { pickedLink } from "./V2Picks";

it("copies a project directory as text and a titled link to the item as Markdown", () => {
  expect(pickedLink("quick-pick-links", "quick-pick links", false)).toBe("docs/future/quick-pick-links/");
  expect(pickedLink("quick-pick-links", "quick-pick links", true)).toBe("- [quick-pick links](docs/future/quick-pick-links/index.md)");
  expect(pickedLink("other", "", true)).toBe("- [other](docs/future/other/index.md)");
  expect(pickedLink("x (y)", "x [y]\nz", true)).toBe("- [x \\[y\\] z](docs/future/x%20%28y%29/index.md)");
});
