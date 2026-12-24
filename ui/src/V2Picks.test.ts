import { expect, it } from "vitest";
import { formatPickedItem } from "./V2Picks";

it("copies a project directory as text and a titled link to the item as Markdown", () => {
  expect(formatPickedItem("quick-pick-links", "quick-pick links", false)).toBe("docs/future/quick-pick-links/");
  expect(formatPickedItem("quick-pick-links", "quick-pick links", true)).toBe("- [quick-pick links](docs/future/quick-pick-links/index.md)");
  expect(formatPickedItem("other", "", true)).toBe("- [other](docs/future/other/index.md)");
  expect(formatPickedItem("x (y)", "x [y]\nz", true)).toBe("- [x \\[y\\] z](docs/future/x%20%28y%29/index.md)");
});
