---
mercurius: ready_to_build s_Mxk2a4wA20JC
stages:
  - read-project-suggestions
  - save-structured-edits
  - put-the-editor-on-the-item-page
---

# Build the structured editor

The [design](design.md) covers the operator's workflow and the on-disk convention. Deliver it in three stages. Each stage runs through the existing v2 entry points and can be checked on its own. The same optional metadata file serves a fresh project and an existing one. Projects can adopt the editor without creating a suggestions file. Existing v2 files that use anchors or aliases need a hand edit when Ranger reports them.

## Shared setup and gates

Use a disposable v2 project for write rehearsals. Exercise a freshly captured item and a hand-authored item with unknown frontmatter, comments, links and supporting sections. Use the existing workspace tree comparisons and generated-client server harness. Change the OpenAPI source in `internal/api/specs/ranger.yml` and regenerate both clients with `make generate` whenever the contract changes.

At each stage update the relevant built-behavior documentation and Unreleased changelog, run `unfurl -i` on edited Markdown, run `make test` and take the result through Terminus and Michael's acceptance. Implementers post progress, verdict and any request in their stage file. The design agent records acceptance on Michael's word. The stages below describe future work.
