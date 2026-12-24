package server

import (
	"context"
	"fmt"

	"github.com/michaelquigley/ranger/internal/api"
	"github.com/michaelquigley/ranger/internal/future"
	"github.com/michaelquigley/ranger/internal/v2/filter"
	v2 "github.com/michaelquigley/ranger/internal/v2/workspace"
)

func (s *Server) GetV2Project(_ context.Context, params api.GetV2ProjectParams) (api.GetV2ProjectRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return notFound, nil
	}
	if wrong != nil {
		return wrong, nil
	}
	snap, out, err := loadV2Project(project.Location(), params.Project)
	if err != nil {
		return nil, err
	}
	if params.Filter.Set {
		out.Filter = api.NewOptV2Filter(wireV2Filter(snap, params.Filter.Value))
	}
	return out, nil
}

// freshV2Project is what mutations answer with, so the response is the
// disk's truth after the write. it carries no filter's answer.
func freshV2Project(root future.Location, name string) (*api.V2Project, error) {
	_, out, err := loadV2Project(root, name)
	return out, err
}

// loadV2Project reads the project from disk and translates it to the wire,
// one status call included.
func loadV2Project(root future.Location, name string) (*v2.Snapshot, *api.V2Project, error) {
	snap, err := v2.Load(root)
	if err != nil {
		return nil, nil, err
	}
	git := v2.GitStatus(root)
	out := &api.V2Project{
		Project:      name,
		Roadmap:      wireV2Lanes(snap.Project.Roadmap),
		Queue:        wireV2Lanes(snap.Project.Queue),
		Order:        wireV2Order(snap.Order, git),
		Items:        make(api.V2ProjectItems, len(snap.Items)),
		Vocabulary:   wireV2Vocabulary(snap),
		Terms:        snap.FilterTerms(),
		FieldNames:   filter.Fields(snap.Vocabulary),
		LaneOptions:  filter.LaneOptions(),
		Fields:       filter.Standard(),
		SavedFilters: wireV2SavedFilters(v2.LoadFilters(root), snap.Vocabulary),
		Needs:        wireV2Needs(snap.Project.Needs),
		Flags:        wireV2Flags(snap.Project.Flags),
	}
	for slug, item := range snap.Items {
		out.Items[slug] = wireV2Summary(item, snap.Project.Items[slug], snap.Vocabulary, wireV2Git(git.Known, git.Items[slug]))
	}
	return snap, out, nil
}

func (s *Server) GetV2Item(_ context.Context, params api.GetV2ItemParams) (api.GetV2ItemRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return notFound, nil
	}
	if wrong != nil {
		return wrong, nil
	}
	snap, err := v2.Load(project.Location())
	if err != nil {
		return nil, err
	}
	item, ok := snap.Items[params.Slug]
	if !ok {
		return &api.ErrorResponse{Message: fmt.Sprintf("no item named %s", params.Slug)}, nil
	}
	git := v2.GitStatus(project.Location())
	summary := snap.Project.Items[params.Slug]
	out := &api.V2Item{
		Content: string(item.Raw), Hash: item.Hash,
		Summary:    wireV2Summary(item, summary, snap.Vocabulary, wireV2Git(git.Known, git.Items[params.Slug])),
		Vocabulary: wireV2Vocabulary(snap),
		LinksOut:   append([]string{}, summary.LinksOut...), LinksIn: append([]string{}, summary.LinksIn...),
		Tasks:     make([]api.V2Task, 0, len(item.Tasks)),
		HasDesign: item.HasDesign, PlanError: optText(item.PlanError),
		Stages:           make(api.V2ItemStages, len(item.Stages)),
		Files:            append([]string{}, item.Files...),
		FieldDiagnostics: make([]api.V2FieldDiagnostic, 0, len(item.FieldErrors)),
	}
	if item.Document != nil {
		out.Document = api.NewOptV2DocumentDiagnostic(api.V2DocumentDiagnostic{
			Reason: api.V2DocumentDiagnosticReason(item.Document.Reason), Message: item.Document.Message,
		})
	}
	for _, field := range item.FieldErrors {
		out.FieldDiagnostics = append(out.FieldDiagnostics, api.V2FieldDiagnostic{
			Field: field.Field, Source: field.Source, Message: field.Message,
		})
	}
	for _, task := range item.Tasks {
		out.Tasks = append(out.Tasks, api.V2Task{Line: task.Line, Checked: task.Checked})
	}
	for _, entry := range item.Log {
		out.Log = append(out.Log, api.LogEntry{Stamp: entry.Stamp, Note: entry.Note})
	}
	if item.Plan != nil {
		out.Plan = api.NewOptV2Plan(api.V2Plan{
			Mercurius: optText(item.Plan.Mercurius),
			Stages:    append([]string{}, item.Plan.Stages...),
		})
	}
	for name, stage := range item.Stages {
		out.Stages[name] = api.V2Stage{
			Title: optText(stage.Title), Status: wireV2StageStatus(stage.Status),
			Terminus: optText(stage.Terminus), Needs: append([]string{}, stage.Needs...),
			Accepted: optText(stage.Accepted), Error: optText(stage.Error),
		}
	}
	return out, nil
}
