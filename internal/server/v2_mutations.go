package server

import (
	"context"
	"errors"
	"fmt"

	"github.com/michaelquigley/ranger/internal/api"
	"github.com/michaelquigley/ranger/internal/slug"
	"github.com/michaelquigley/ranger/internal/v2/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
	v2 "github.com/michaelquigley/ranger/internal/v2/workspace"
)

// every v2 mutation resolves the project as a v2 one, runs one workspace
// gesture, and answers with the project read fresh after the write. a
// guard refusal is a typed conflict, a gesture that cannot mean anything
// against the files is a 400 naming why, and anything else is the server's
// error verbatim.

// v2Outcome sorts a gesture's error into the three answers every v2
// mutation shares. conflict and refusal are nil when err is neither.
func v2Outcome(err error) (conflict *api.Conflict, refusal string, fault error) {
	if c, ok := asConflict(err); ok {
		return c, "", nil
	}
	var r *v2.Refusal
	if errors.As(err, &r) {
		return nil, r.Msg, nil
	}
	return nil, "", err
}

func placement(place api.V2Placement) v2.Placement {
	return v2.Placement{Neighbor: place.Neighbor, Side: document.Side(place.Side), ExpectedVersion: place.ExpectedVersion}
}

func (s *Server) CaptureV2Item(_ context.Context, req *api.CaptureV2ItemReq, params api.CaptureV2ItemParams) (api.CaptureV2ItemRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.CaptureV2ItemNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.CaptureV2ItemBadRequest{Message: wrong.Message}, nil
	}
	// prevalidated, as in v1: no draft is written for a title capture could
	// never finalize.
	if req.Title == "" {
		return &api.CaptureV2ItemBadRequest{Message: "title must not be empty"}, nil
	}
	if slug.FromTitle(req.Title) == "" {
		return &api.CaptureV2ItemBadRequest{Message: "title reduces to an empty slug; there is no directory name to derive"}, nil
	}
	root := project.Location()
	// a degraded project refuses with its repository error, bytes untouched.
	if _, err := v2.Load(root); err != nil {
		return nil, err
	}
	temp, err := v2.CreateDraft(root, req.Title, req.Body.Or(""))
	if err != nil {
		return nil, err
	}
	fin, err := v2.FinalizeDraft(root, temp)
	if err != nil {
		return nil, err
	}
	switch fin.Outcome {
	case v2.Finalized:
		fresh, err := freshV2Project(root, params.Project)
		if err != nil {
			return nil, err
		}
		return &api.V2ItemLanded{Slug: fin.Slug, Project: *fresh}, nil
	case v2.Collision:
		return &api.Conflict{
			Reason:   api.ConflictReasonSlugCollision,
			Message:  fmt.Sprintf("%s already exists; the draft is preserved", fin.DestPath),
			TempPath: api.NewOptString(fin.TempPath),
			DestPath: api.NewOptString(fin.DestPath),
		}, nil
	default:
		return nil, fmt.Errorf("capture finalized unexpectedly (outcome %d); draft kept at %s", fin.Outcome, fin.TempPath)
	}
}

func (s *Server) SetV2State(_ context.Context, req *api.SetV2StateReq, params api.SetV2StateParams) (api.SetV2StateRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.SetV2StateNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.SetV2StateBadRequest{Message: wrong.Message}, nil
	}
	var place *v2.Placement
	if p, ok := req.Place.Get(); ok {
		wanted := placement(p)
		place = &wanted
	}
	err = v2.Transition(project.Location(), params.Slug, model.State(req.State), req.ExpectedHash, place)
	if conflict, refusal, fault := v2Outcome(err); conflict != nil {
		return conflict, nil
	} else if refusal != "" {
		return &api.SetV2StateBadRequest{Message: refusal}, nil
	} else if fault != nil {
		return nil, fault
	}
	return freshV2Project(project.Location(), params.Project)
}

func (s *Server) SaveV2Content(_ context.Context, req *api.SaveV2ContentReq, params api.SaveV2ContentParams) (api.SaveV2ContentRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.SaveV2ContentNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.SaveV2ContentBadRequest{Message: wrong.Message}, nil
	}
	err = v2.SaveContent(project.Location(), params.Slug, []byte(req.Content), req.ExpectedHash)
	if conflict, refusal, fault := v2Outcome(err); conflict != nil {
		return conflict, nil
	} else if refusal != "" {
		return &api.SaveV2ContentBadRequest{Message: refusal}, nil
	} else if fault != nil {
		return nil, fault
	}
	return freshV2Project(project.Location(), params.Project)
}

func (s *Server) PatchV2Fields(_ context.Context, req *api.PatchV2FieldsReq, params api.PatchV2FieldsParams) (api.PatchV2FieldsRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.PatchV2FieldsNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.PatchV2FieldsBadRequest{Message: wrong.Message}, nil
	}
	err = v2.SaveFields(project.Location(), params.Slug, fieldEdits(req), req.ExpectedHash)
	if conflict, refusal, fault := v2Outcome(err); conflict != nil {
		return conflict, nil
	} else if refusal != "" {
		return &api.PatchV2FieldsBadRequest{Message: refusal}, nil
	} else if fault != nil {
		return nil, fault
	}
	return freshV2Project(project.Location(), params.Project)
}

func (s *Server) SetV2Task(_ context.Context, req *api.SetV2TaskReq, params api.SetV2TaskParams) (api.SetV2TaskRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.SetV2TaskNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.SetV2TaskBadRequest{Message: wrong.Message}, nil
	}
	err = v2.SetTask(project.Location(), params.Slug, req.Line, req.Checked, req.ExpectedHash)
	if conflict, refusal, fault := v2Outcome(err); conflict != nil {
		return conflict, nil
	} else if refusal != "" {
		return &api.SetV2TaskBadRequest{Message: refusal}, nil
	} else if fault != nil {
		return nil, fault
	}
	return freshV2Project(project.Location(), params.Project)
}

// fieldEdits maps the sparse request onto the patch: an omitted field stays
// nil, and the decoder leaves an omitted list nil and a sent `[]` empty.
func fieldEdits(req *api.PatchV2FieldsReq) document.FieldEdits {
	optional := func(value api.OptString) *string {
		if v, ok := value.Get(); ok {
			return &v
		}
		return nil
	}
	edits := document.FieldEdits{Title: optional(req.Title), One: req.One.Value, Many: req.Many.Value, Body: optional(req.Body)}
	if req.Tags != nil {
		edits.Tags = &req.Tags
	}
	return edits
}

func (s *Server) PatchV2Metadata(_ context.Context, req *api.PatchV2MetadataReq, params api.PatchV2MetadataParams) (api.PatchV2MetadataRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.PatchV2MetadataNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.PatchV2MetadataBadRequest{Message: wrong.Message}, nil
	}
	targets := make([]v2.MetadataTarget, 0, len(req.Items))
	for i := range req.Items {
		item := &req.Items[i]
		target := v2.MetadataTarget{Slug: item.Slug, ExpectedHash: item.ExpectedHash, One: item.One.Value, Many: item.Many.Value}
		// as in fieldEdits: nil is omitted, and an empty list clears.
		if item.Tags != nil {
			target.Tags = &item.Tags
		}
		targets = append(targets, target)
	}
	err = v2.SaveMetadata(project.Location(), targets)
	if conflict, refusal, fault := v2Outcome(err); conflict != nil {
		return conflict, nil
	} else if refusal != "" {
		return &api.PatchV2MetadataBadRequest{Message: refusal}, nil
	} else if fault != nil {
		return nil, fault
	}
	return freshV2Project(project.Location(), params.Project)
}

func (s *Server) DeleteV2Item(_ context.Context, req *api.DeleteV2ItemReq, params api.DeleteV2ItemParams) (api.DeleteV2ItemRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.DeleteV2ItemNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.DeleteV2ItemBadRequest{Message: wrong.Message}, nil
	}
	err = v2.Delete(project.Location(), params.Slug, req.ExpectedHash, req.ExpectedOrderVersion)
	if conflict, refusal, fault := v2Outcome(err); conflict != nil {
		return conflict, nil
	} else if refusal != "" {
		return &api.DeleteV2ItemBadRequest{Message: refusal}, nil
	} else if fault != nil {
		return nil, fault
	}
	return freshV2Project(project.Location(), params.Project)
}

func (s *Server) PlaceV2Item(_ context.Context, req *api.PlaceV2ItemReq, params api.PlaceV2ItemParams) (api.PlaceV2ItemRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.PlaceV2ItemNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.PlaceV2ItemBadRequest{Message: wrong.Message}, nil
	}
	err = v2.Place(project.Location(), req.Slug, req.ExpectedHash, placement(req.Place))
	if conflict, refusal, fault := v2Outcome(err); conflict != nil {
		return conflict, nil
	} else if refusal != "" {
		return &api.PlaceV2ItemBadRequest{Message: refusal}, nil
	} else if fault != nil {
		return nil, fault
	}
	return freshV2Project(project.Location(), params.Project)
}

func (s *Server) SaveV2Filter(_ context.Context, req *api.SaveV2FilterReq, params api.SaveV2FilterParams) (api.SaveV2FilterRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.SaveV2FilterNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.SaveV2FilterBadRequest{Message: wrong.Message}, nil
	}
	err = v2.SaveFilter(project.Location(), req.Name, req.Expression, req.ExpectedVersion)
	if conflict, refusal, fault := v2Outcome(err); conflict != nil {
		return conflict, nil
	} else if refusal != "" {
		return &api.SaveV2FilterBadRequest{Message: refusal}, nil
	} else if fault != nil {
		return nil, fault
	}
	return freshV2Project(project.Location(), params.Project)
}

func (s *Server) RenameV2Filter(_ context.Context, req *api.RenameV2FilterReq, params api.RenameV2FilterParams) (api.RenameV2FilterRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.RenameV2FilterNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.RenameV2FilterBadRequest{Message: wrong.Message}, nil
	}
	err = v2.RenameFilter(project.Location(), req.Name, req.To, req.ExpectedVersion)
	if conflict, refusal, fault := v2Outcome(err); conflict != nil {
		return conflict, nil
	} else if refusal != "" {
		return &api.RenameV2FilterBadRequest{Message: refusal}, nil
	} else if fault != nil {
		return nil, fault
	}
	return freshV2Project(project.Location(), params.Project)
}

func (s *Server) RemoveV2Filter(_ context.Context, req *api.RemoveV2FilterReq, params api.RemoveV2FilterParams) (api.RemoveV2FilterRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.RemoveV2FilterNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.RemoveV2FilterBadRequest{Message: wrong.Message}, nil
	}
	err = v2.RemoveFilter(project.Location(), req.Name, req.ExpectedVersion)
	if conflict, refusal, fault := v2Outcome(err); conflict != nil {
		return conflict, nil
	} else if refusal != "" {
		return &api.RemoveV2FilterBadRequest{Message: refusal}, nil
	} else if fault != nil {
		return nil, fault
	}
	return freshV2Project(project.Location(), params.Project)
}

func (s *Server) SetV2DefaultFilter(_ context.Context, req *api.SetV2DefaultFilterReq, params api.SetV2DefaultFilterParams) (api.SetV2DefaultFilterRes, error) {
	project, notFound, wrong, err := s.resolve(params.Project, v2.V2)
	if err != nil {
		return nil, err
	}
	if notFound != nil {
		return (*api.SetV2DefaultFilterNotFound)(notFound), nil
	}
	if wrong != nil {
		return &api.SetV2DefaultFilterBadRequest{Message: wrong.Message}, nil
	}
	err = v2.SetDefaultFilter(project.Location(), model.ViewName(req.View), req.Name.Or(""), req.ExpectedVersion)
	if conflict, refusal, fault := v2Outcome(err); conflict != nil {
		return conflict, nil
	} else if refusal != "" {
		return &api.SetV2DefaultFilterBadRequest{Message: refusal}, nil
	} else if fault != nil {
		return nil, fault
	}
	return freshV2Project(project.Location(), params.Project)
}
