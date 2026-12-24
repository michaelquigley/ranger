package server

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/api"
	"github.com/michaelquigley/ranger/internal/config"
	"github.com/michaelquigley/ranger/internal/document"
)

type (
	batchItem = api.PatchV2MetadataReqItemsItem
	batchOne  = api.PatchV2MetadataReqItemsItemOne
	batchMany = api.PatchV2MetadataReqItemsItemMany
)

var (
	optBatchOne  = api.NewOptPatchV2MetadataReqItemsItemOne
	optBatchMany = api.NewOptPatchV2MetadataReqItemsItemMany
)

const batchHead = "---\ntitle: probe\nstate: inbox\ncreated: 2026-12-02\n"

func batchRoot(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	writeV2File(t, root, "docs/future/.ranger/version.yaml", "version: 2\n")
	writeV2File(t, root, metadataRel, "tags: [epic, story]\nslots: {milestone: {one: [v0.1.x]}, subsystem: {many: [cli, ui]}}\n")
	for slug, fields := range map[string]string{
		"a": "tags: [story, spike]\nmilestone: v0.1.x\n",
		"b": "tags: [story]\nsubsystem: [cli]\n",
		"c": "tags: [epic, spike]\nsubsystem: [ui]\n",
		"d": "tags: [story, spike]\n",
	} {
		writeV2File(t, root, "docs/future/"+slug+"/index.md", batchHead+fields+"---\nbody\n")
	}
	return root
}

// the design's example through the generated client: the project read gives
// the vocabulary and the hashes, and the answer is the project after it.
func TestV2MetadataBatchOverHTTP(t *testing.T) {
	ctx := context.Background()
	root, v1Root := batchRoot(t), healthyRoot(t)
	client := v2FixtureClient(t, config.ProjectRef{Root: root, Name: "batch"}, config.ProjectRef{Root: v1Root, Name: "one"})
	opened := readV2Project(t, client, "batch")
	if v := opened.Vocabulary; !slices.Equal(v.Tags, []string{"epic", "story"}) || len(v.Slots) != 2 || v.Slots[0].Name != "milestone" || !v.Slots[1].Many {
		t.Fatalf("vocabulary = %+v", v)
	}
	hash := func(slug string) string { return opened.Items[slug].Hash }
	patch := func(project string, items ...batchItem) (api.PatchV2MetadataRes, error) {
		return client.PatchV2Metadata(ctx, &api.PatchV2MetadataReq{Items: items}, api.PatchV2MetadataParams{Project: project})
	}
	before := treeOf(t, root)
	first := batchItem{Slug: "a", ExpectedHash: hash("a"), Tags: []string{"story"}, Many: optBatchMany(batchMany{"subsystem": {"ui"}})}

	res, err := patch("batch", first, batchItem{Slug: "b", ExpectedHash: "stale"})
	if c, ok := res.(*api.Conflict); err != nil || !ok || c.Reason != api.ConflictReasonItemConflict {
		t.Errorf("stale last pick = %#v, %v", res, err)
	}
	for name, tt := range map[string]struct {
		items []batchItem
		says  string
	}{
		"undeclared":      {[]batchItem{first, {Slug: "b", ExpectedHash: hash("b"), One: optBatchOne(batchOne{"nowhere": "x"})}}, "does not declare nowhere"},
		"a repeated pick": {[]batchItem{first, first}, "named twice"},
		"no picks":        {[]batchItem{}, "no items"},
	} {
		res, err := patch("batch", tt.items...)
		if r, ok := res.(*api.PatchV2MetadataBadRequest); err != nil || !ok || !strings.Contains(r.Message, tt.says) {
			t.Errorf("%s = %#v, %v", name, res, err)
		}
	}
	res, err = patch("one", first)
	if r, ok := res.(*api.PatchV2MetadataBadRequest); err != nil || !ok || !strings.Contains(r.Message, "uses convention v1") {
		t.Errorf("v1 project = %#v, %v", res, err)
	}
	if after := treeOf(t, root); !maps.Equal(after, before) {
		t.Fatalf("a refused batch wrote to the tree")
	}

	res, err = patch("batch", first,
		batchItem{Slug: "b", ExpectedHash: hash("b"), One: optBatchOne(batchOne{"milestone": "v0.1.x"}), Many: optBatchMany(batchMany{"subsystem": {"cli", "ui"}})},
		batchItem{Slug: "c", ExpectedHash: hash("c"), Tags: []string{"epic"}, One: optBatchOne(batchOne{"milestone": "v0.1.x"})})
	project, ok := res.(*api.V2Project)
	if err != nil || !ok {
		t.Fatalf("batch = %#v, %v", res, err)
	}
	for slug, want := range map[string]struct{ tags, milestone, subsystem []string }{
		"a": {[]string{"story"}, []string{"v0.1.x"}, []string{"ui"}},
		"b": {[]string{"story"}, []string{"v0.1.x"}, []string{"cli", "ui"}},
		"c": {[]string{"epic"}, []string{"v0.1.x"}, []string{"ui"}},
		"d": {[]string{"story", "spike"}, nil, nil},
	} {
		got := project.Items[slug]
		if !slices.Equal(got.Tags, want.tags) || !slices.Equal(got.Slots["milestone"], want.milestone) || !slices.Equal(got.Slots["subsystem"], want.subsystem) {
			t.Errorf("%s = %+v, %+v", slug, got.Tags, got.Slots)
		}
	}
	if project.Items["d"].Hash != hash("d") {
		t.Errorf("the item nobody picked changed")
	}

	// a sent empty value clears, in either shape, and an omitted one is kept.
	res, err = patch("batch",
		batchItem{Slug: "a", ExpectedHash: project.Items["a"].Hash, One: optBatchOne(batchOne{"milestone": ""})},
		batchItem{Slug: "b", ExpectedHash: project.Items["b"].Hash, Tags: []string{}, Many: optBatchMany(batchMany{"subsystem": {}})})
	if _, ok := res.(*api.V2Project); err != nil || !ok {
		t.Fatalf("clears = %#v, %v", res, err)
	}
	if got := readV2Item(t, client, "batch", "a").Content; got != batchHead+"tags:\n  - story\nsubsystem:\n  - ui\n---\nbody\n" {
		t.Errorf("a =\n%s", got)
	}
	if got := readV2Item(t, client, "batch", "b").Content; got != batchHead+"milestone: v0.1.x\n---\nbody\n" {
		t.Errorf("b =\n%s", got)
	}
}

// the summary names what a structured edit would refuse, for the queue to say
// so before it is asked.
func TestV2SummariesNameUnreadableFields(t *testing.T) {
	root := batchRoot(t)
	client := v2FixtureClient(t, config.ProjectRef{Root: root, Name: "batch"})
	writeV2File(t, root, "docs/future/a/index.md", batchHead+"tags: [story]\nsubsystem: ui\n---\n")
	writeV2File(t, root, "docs/future/b/index.md", "---\ntitle: [probe\n---\n")
	items := readV2Project(t, client, "batch").Items
	for slug, want := range map[string][]string{"a": {"subsystem"}, "b": {"tags", "milestone", "subsystem"}, "c": nil} {
		if got := items[slug].UnreadableFields; !slices.Equal(got, want) {
			t.Errorf("%s = %v, want %v", slug, got, want)
		}
	}
	if got := readV2Item(t, client, "batch", "a").Summary.UnreadableFields; !slices.Equal(got, []string{"subsystem"}) {
		t.Errorf("item read = %v", got)
	}
}

// what a batch says about where it stopped reaches the browser, whether the
// write was refused or failed.
func TestV2OutcomeKeepsAPartialBatchsMessage(t *testing.T) {
	stopped := func(cause error) error { return fmt.Errorf("updated a, then stopped at b: %w", cause) }
	conflict, _, _ := v2Outcome(stopped(&document.ConflictError{Path: filepath.Join("b", "index.md")}))
	if conflict == nil || !strings.HasPrefix(conflict.Message, "updated a, then stopped at b: ") {
		t.Errorf("conflict = %+v", conflict)
	}
	if _, _, fault := v2Outcome(stopped(errors.New("disk full"))); fault == nil || fault.Error() != "updated a, then stopped at b: disk full" {
		t.Errorf("fault = %v", fault)
	}
}
