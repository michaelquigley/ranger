package server

import (
	"context"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/api"
	"github.com/michaelquigley/ranger/internal/config"
)

func laneItems(lanes []api.V2Lane, state api.V2State) []string {
	for _, lane := range lanes {
		if lane.State == state {
			return lane.Items
		}
	}
	return nil
}

// each v2 gesture runs through the generated client and router, and each
// answer is the project read fresh from disk after the write.
func TestV2GesturesOverHTTP(t *testing.T) {
	ctx := context.Background()
	root := copyRehearsal(t, "screeningroom")
	client := v2FixtureClient(t, config.ProjectRef{Root: root, Name: "screen"})
	const fullscreen, unwatched = "fullscreen-in-the-client", "mark-unwatched-leaves-a-resume-card"

	landed, err := client.CaptureV2Item(ctx, &api.CaptureV2ItemReq{Title: "Queue the next thing"}, api.CaptureV2ItemParams{Project: "screen"})
	capture, ok := landed.(*api.V2ItemLanded)
	if err != nil || !ok || capture.Slug != "queue-the-next-thing" ||
		!slices.Contains(laneItems(capture.Project.Queue, api.V2StateInbox), "queue-the-next-thing") {
		t.Fatalf("capture = %#v, %v", landed, err)
	}

	// out of the Inbox, placed before another item.
	item := readV2Item(t, client, "screen", "queue-the-next-thing")
	res, err := client.SetV2State(ctx, &api.SetV2StateReq{
		State: api.V2StatePending, ExpectedHash: item.Hash,
		Place: api.NewOptV2Placement(api.V2Placement{
			Neighbor: unwatched, Side: api.V2PlacementSideBefore, ExpectedVersion: capture.Project.Order.Version.Value,
		}),
	}, api.SetV2StateParams{Project: "screen", Slug: "queue-the-next-thing"})
	project, ok := res.(*api.V2Project)
	if err != nil || !ok || !slices.Equal(laneItems(project.Queue, api.V2StatePending),
		[]string{fullscreen, "queue-the-next-thing", unwatched}) {
		t.Fatalf("state and place = %#v, %v", res, err)
	}
	if project.Items["queue-the-next-thing"].Since.Value == "" {
		t.Errorf("since was not set: %+v", project.Items["queue-the-next-thing"])
	}

	// a move within the lane, guarded by the item and the order, reads the
	// same in both views.
	want := []string{unwatched, fullscreen, "queue-the-next-thing"}
	placed, err := client.PlaceV2Item(ctx, &api.PlaceV2ItemReq{
		Slug: unwatched, ExpectedHash: project.Items[unwatched].Hash,
		Place: api.V2Placement{Neighbor: fullscreen, Side: api.V2PlacementSideBefore, ExpectedVersion: project.Order.Version.Value},
	}, api.PlaceV2ItemParams{Project: "screen"})
	if project, ok = placed.(*api.V2Project); err != nil || !ok ||
		!slices.Equal(laneItems(project.Queue, api.V2StatePending), want) || !slices.Equal(laneItems(project.Roadmap, api.V2StatePending), want) {
		t.Fatalf("place = %#v, %v", placed, err)
	}

	// one task checked, by the line the item read gave it.
	const punchlist = "look-and-feel-pass"
	item = readV2Item(t, client, "screen", punchlist)
	tasked, err := client.SetV2Task(ctx, &api.SetV2TaskReq{Line: item.Tasks[1].Line, Checked: true, ExpectedHash: item.Hash},
		api.SetV2TaskParams{Project: "screen", Slug: punchlist})
	if project, ok = tasked.(*api.V2Project); err != nil || !ok || project.Items[punchlist].Checklist != (api.V2Checklist{Open: 1, Total: 4}) {
		t.Fatalf("task = %#v, %v", tasked, err)
	}
	if after := readV2Item(t, client, "screen", punchlist); after.Tasks[0].Checked || !after.Tasks[1].Checked {
		t.Errorf("tasks = %+v", after.Tasks)
	}

	// a verbatim save, then a delete under the hash and the order's version.
	item = readV2Item(t, client, "screen", fullscreen)
	saved, err := client.SaveV2Content(ctx, &api.SaveV2ContentReq{Content: item.Content + "\nmore\n", ExpectedHash: item.Hash},
		api.SaveV2ContentParams{Project: "screen", Slug: fullscreen})
	if project, ok = saved.(*api.V2Project); err != nil || !ok {
		t.Fatalf("save = %#v, %v", saved, err)
	}
	item = readV2Item(t, client, "screen", fullscreen)
	deleted, err := client.DeleteV2Item(ctx, &api.DeleteV2ItemReq{
		ExpectedHash: item.Hash, ExpectedOrderVersion: project.Order.Version.Value,
	}, api.DeleteV2ItemParams{Project: "screen", Slug: fullscreen})
	if project, ok = deleted.(*api.V2Project); err != nil || !ok {
		t.Fatalf("delete = %#v, %v", deleted, err)
	}
	if _, exists := project.Items[fullscreen]; exists {
		t.Errorf("deleted item still in the payload")
	}
	if _, err := os.Stat(filepath.Join(root, "docs", "future", fullscreen)); !os.IsNotExist(err) {
		t.Errorf("deleted item's directory survives: %v", err)
	}
}

func TestV2GestureRefusalsOverHTTP(t *testing.T) {
	ctx := context.Background()
	v1Root, root := healthyRoot(t), copyRehearsal(t, "screeningroom")
	client := v2FixtureClient(t, config.ProjectRef{Root: root, Name: "screen"}, config.ProjectRef{Root: v1Root, Name: "one"})
	const fullscreen = "fullscreen-in-the-client"
	project := readV2Project(t, client, "screen")
	item := readV2Item(t, client, "screen", fullscreen)
	before := treeOf(t, root)

	res, err := client.SetV2State(ctx, &api.SetV2StateReq{State: api.V2StateHorizon, ExpectedHash: "stale"},
		api.SetV2StateParams{Project: "screen", Slug: fullscreen})
	if c, ok := res.(*api.Conflict); err != nil || !ok || c.Reason != api.ConflictReasonItemConflict {
		t.Errorf("stale hash = %#v, %v", res, err)
	}
	task := &api.SetV2TaskReq{Line: 1, Checked: true, ExpectedHash: "stale"}
	tasked, err := client.SetV2Task(ctx, task, api.SetV2TaskParams{Project: "screen", Slug: fullscreen})
	if c, ok := tasked.(*api.Conflict); err != nil || !ok || c.Reason != api.ConflictReasonItemConflict {
		t.Errorf("stale task = %#v, %v", tasked, err)
	}
	task.ExpectedHash = item.Hash
	tasked, err = client.SetV2Task(ctx, task, api.SetV2TaskParams{Project: "screen", Slug: fullscreen})
	if refusal, ok := tasked.(*api.SetV2TaskBadRequest); err != nil || !ok || !strings.Contains(refusal.Message, "no task on line 1") {
		t.Errorf("no such task = %#v, %v", tasked, err)
	}
	place := func(neighbor, version string) *api.PlaceV2ItemReq {
		return &api.PlaceV2ItemReq{Slug: fullscreen, ExpectedHash: item.Hash,
			Place: api.V2Placement{Neighbor: neighbor, Side: api.V2PlacementSideAfter, ExpectedVersion: version}}
	}
	placed, err := client.PlaceV2Item(ctx, place("mark-unwatched-leaves-a-resume-card", "stale"), api.PlaceV2ItemParams{Project: "screen"})
	if c, ok := placed.(*api.Conflict); err != nil || !ok || c.Reason != api.ConflictReasonOrderConflict {
		t.Errorf("stale order = %#v, %v", placed, err)
	}
	placed, err = client.PlaceV2Item(ctx, place("nowhere", project.Order.Version.Value), api.PlaceV2ItemParams{Project: "screen"})
	if r, ok := placed.(*api.PlaceV2ItemBadRequest); err != nil || !ok || !strings.Contains(r.Message, "nowhere") {
		t.Errorf("neighbor not in the lane = %#v, %v", placed, err)
	}
	deleted, err := client.DeleteV2Item(ctx, &api.DeleteV2ItemReq{ExpectedHash: item.Hash, ExpectedOrderVersion: "stale"},
		api.DeleteV2ItemParams{Project: "screen", Slug: fullscreen})
	if c, ok := deleted.(*api.Conflict); err != nil || !ok || c.Reason != api.ConflictReasonOrderConflict {
		t.Errorf("stale delete = %#v, %v", deleted, err)
	}
	landed, err := client.CaptureV2Item(ctx, &api.CaptureV2ItemReq{Title: "!!!"}, api.CaptureV2ItemParams{Project: "screen"})
	if _, ok := landed.(*api.CaptureV2ItemBadRequest); err != nil || !ok {
		t.Errorf("empty slug = %#v, %v", landed, err)
	}
	if after := treeOf(t, root); !maps.Equal(after, before) {
		t.Fatalf("a refused gesture wrote to the tree")
	}

	landed, err = client.CaptureV2Item(ctx, &api.CaptureV2ItemReq{Title: "Fullscreen in the client"}, api.CaptureV2ItemParams{Project: "screen"})
	c, ok := landed.(*api.Conflict)
	if err != nil || !ok || c.Reason != api.ConflictReasonSlugCollision || !c.TempPath.Set || !c.DestPath.Set {
		t.Fatalf("collision = %#v, %v", landed, err)
	}
	if _, err := os.Stat(c.TempPath.Value); err != nil {
		t.Errorf("draft not preserved: %v", err)
	}

	wrong, err := client.SetV2State(ctx, &api.SetV2StateReq{State: api.V2StateHorizon, ExpectedHash: item.Hash},
		api.SetV2StateParams{Project: "one", Slug: fullscreen})
	if r, ok := wrong.(*api.SetV2StateBadRequest); err != nil || !ok || !strings.Contains(r.Message, "uses convention v1") {
		t.Errorf("v2 gesture on v1 = %#v, %v", wrong, err)
	}
}

// a structured save through the generated client: the changed field only,
// answered with the fresh project; a stale hash, an unsafe patch and a v1
// project each leave the tree as it was.
func TestV2FieldSaveOverHTTP(t *testing.T) {
	ctx := context.Background()
	v1Root, root := healthyRoot(t), copyRehearsal(t, "screeningroom")
	client := v2FixtureClient(t, config.ProjectRef{Root: root, Name: "screen"}, config.ProjectRef{Root: v1Root, Name: "one"})
	const fullscreen = "fullscreen-in-the-client"
	writeV2File(t, root, metadataRel, "slots: {subsystem: {many: []}, milestone: {one: []}}\n")
	flow := filepath.Join(root, "docs", "future", "flow", "index.md")
	if err := os.MkdirAll(filepath.Dir(flow), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(flow, []byte("---\n{\n  title: A,\n  state: inbox,\n  milestone: v1,\n  created: 2026-12-02\n}\n---\nbody\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	item, flowItem := readV2Item(t, client, "screen", fullscreen), readV2Item(t, client, "screen", "flow")
	before := treeOf(t, root)

	res, err := client.PatchV2Fields(ctx, &api.PatchV2FieldsReq{ExpectedHash: "stale", One: api.NewOptPatchV2FieldsReqOne(api.PatchV2FieldsReqOne{"milestone": "v2"})},
		api.PatchV2FieldsParams{Project: "screen", Slug: fullscreen})
	if c, ok := res.(*api.Conflict); err != nil || !ok || c.Reason != api.ConflictReasonItemConflict {
		t.Errorf("stale hash = %#v, %v", res, err)
	}
	res, err = client.PatchV2Fields(ctx, &api.PatchV2FieldsReq{ExpectedHash: flowItem.Hash, One: api.NewOptPatchV2FieldsReqOne(api.PatchV2FieldsReqOne{"milestone": "v2"}), Body: api.NewOptString("new\n")},
		api.PatchV2FieldsParams{Project: "screen", Slug: "flow"})
	if r, ok := res.(*api.PatchV2FieldsBadRequest); err != nil || !ok || !strings.Contains(r.Message, "flow mapping") || !strings.Contains(r.Message, "edit the raw Markdown") {
		t.Errorf("unsafe patch = %#v, %v", res, err)
	}
	res, err = client.PatchV2Fields(ctx, &api.PatchV2FieldsReq{ExpectedHash: item.Hash, One: api.NewOptPatchV2FieldsReqOne(api.PatchV2FieldsReqOne{"milestone": "v2"})},
		api.PatchV2FieldsParams{Project: "one", Slug: fullscreen})
	if r, ok := res.(*api.PatchV2FieldsBadRequest); err != nil || !ok || !strings.Contains(r.Message, "uses convention v1") {
		t.Errorf("v1 project = %#v, %v", res, err)
	}
	if after := treeOf(t, root); !maps.Equal(after, before) {
		t.Fatalf("a refused field save wrote to the tree")
	}

	// an empty list clears; an omitted one is untouched.
	res, err = client.PatchV2Fields(ctx, &api.PatchV2FieldsReq{
		ExpectedHash: item.Hash, One: api.NewOptPatchV2FieldsReqOne(api.PatchV2FieldsReqOne{"milestone": "v0.1.x"}), Tags: []string{"spike"},
		Many: api.NewOptPatchV2FieldsReqMany(api.PatchV2FieldsReqMany{"subsystem": {}}),
	}, api.PatchV2FieldsParams{Project: "screen", Slug: fullscreen})
	project, ok := res.(*api.V2Project)
	if err != nil || !ok || !slices.Equal(project.Items[fullscreen].Tags, []string{"spike"}) {
		t.Fatalf("save = %#v, %v", res, err)
	}
	saved := readV2Item(t, client, "screen", fullscreen)
	if !slices.Equal(saved.Summary.Slots["milestone"], []string{"v0.1.x"}) || saved.Hash == item.Hash || project.Items[fullscreen].Hash != saved.Hash {
		t.Errorf("saved item = %+v", saved)
	}
	want := strings.Replace(item.Content, "  - dfw:window-fullscreen\n", "  - dfw:window-fullscreen\nmilestone: v0.1.x\n", 1)
	want = strings.Replace(want, "tags: [story]\n", "tags:\n  - spike\n", 1)
	if saved.Content != want {
		t.Errorf("content =\n%s\nwant\n%s", saved.Content, want)
	}
}
