package server

import (
	"github.com/michaelquigley/ranger/internal/api"
	"github.com/michaelquigley/ranger/internal/v2/filter"
	"github.com/michaelquigley/ranger/internal/v2/model"
	v2 "github.com/michaelquigley/ranger/internal/v2/workspace"
)

func wireV2Lanes(lanes []model.Lane) []api.V2Lane {
	out := make([]api.V2Lane, 0, len(lanes))
	for _, lane := range lanes {
		out = append(out, api.V2Lane{State: api.V2State(lane.State), Items: append([]string{}, lane.Items...)})
	}
	return out
}

func wireV2Order(order v2.OrderFile, git v2.ProjectGitStatus) api.V2Order {
	out := api.V2Order{Version: optText(order.Version), Git: wireV2Git(git.Known, git.Order)}
	if order.Err != nil {
		out.Error = api.NewOptString(order.Err.Error())
	}
	return out
}

func wireV2Summary(item v2.Item, summary *model.ItemSummary, git api.OptV2GitMark) api.V2ItemSummary {
	out := api.V2ItemSummary{
		Title: item.Title, State: api.V2State(item.Lane()), Hash: item.Hash,
		Created: optText(item.Created), Since: optText(item.Since),
		Tags:     append([]string{}, item.Tags...),
		Includes: wireV2Targets(item.Includes), Requires: wireV2Targets(item.Requires), BlockedOn: wireV2Targets(item.BlockedOn),
		Checklist: api.V2Checklist{Open: item.Checklist.Open, Total: item.Checklist.Total},
		Needs:     wireV2Needs(summary.Needs), Flags: wireV2Flags(summary.Flags), Git: git,
	}
	if item.Kind != "" {
		out.Kind = api.NewOptV2ItemSummaryKind(api.V2ItemSummaryKind(item.Kind))
	}
	if summary.Progress.Position != "" {
		out.Progress = api.NewOptV2Progress(wireV2Progress(summary.Progress))
	}
	return out
}

func wireV2Targets(targets []model.Target) []string {
	out := make([]string, 0, len(targets))
	for _, target := range targets {
		out = append(out, target.String())
	}
	return out
}

func wireV2Progress(progress model.Progress) api.V2Progress {
	out := api.V2Progress{
		Position: api.V2ProgressPosition(progress.Position), Stage: optText(progress.Stage),
		Status: wireV2StageStatus(progress.Status),
	}
	if progress.Stage != "" {
		out.Number = api.NewOptInt(progress.Number)
		out.Total = api.NewOptInt(progress.Total)
	}
	if progress.Verdict.Broker != "" {
		out.Verdict = api.NewOptV2Verdict(api.V2Verdict{
			Broker: api.V2VerdictBroker(progress.Verdict.Broker), Value: progress.Verdict.Value,
		})
	}
	return out
}

func wireV2StageStatus(status model.StageStatus) api.OptV2StageStatus {
	if status == "" {
		return api.OptV2StageStatus{}
	}
	return api.NewOptV2StageStatus(api.V2StageStatus(status))
}

func wireV2Needs(needs []model.Need) []api.V2Need {
	out := make([]api.V2Need, 0, len(needs))
	for _, need := range needs {
		out = append(out, api.V2Need{
			Item: need.Item, Stage: optText(need.Stage), Request: optText(need.Request), Acceptance: need.Acceptance,
		})
	}
	return out
}

func wireV2Flags(flags []model.Flag) []api.V2Flag {
	out := make([]api.V2Flag, 0, len(flags))
	for _, flag := range flags {
		wf := api.V2Flag{
			Kind: api.V2FlagKind(flag.Kind), Item: optText(flag.Item),
			Target: optText(flag.Target), Diagnostic: optText(flag.Diagnostic),
		}
		if flag.Line != 0 {
			wf.Line = api.NewOptInt(flag.Line)
		}
		if flag.Relation != "" {
			wf.Relation = api.NewOptV2Relation(api.V2Relation(flag.Relation))
		}
		out = append(out, wf)
	}
	return out
}

func wireV2Links(links []model.Link) []api.V2Link {
	out := make([]api.V2Link, 0, len(links))
	for _, link := range links {
		out = append(out, api.V2Link{
			From: link.From, Relation: api.V2Relation(link.Relation),
			Slug: link.Target.Slug, Project: optText(link.Target.Project),
		})
	}
	return out
}

func wireV2Git(known bool, mark v2.GitMark) api.OptV2GitMark {
	if !known {
		return api.OptV2GitMark{}
	}
	return api.NewOptV2GitMark(api.V2GitMark{Staged: mark.Staged, Unstaged: mark.Unstaged, New: mark.New})
}

func optText(text string) api.OptString {
	if text == "" {
		return api.OptString{}
	}
	return api.NewOptString(text)
}

// wireV2Filter answers expression over snap. one that cannot be read is an
// answer too, and leaves the project it came with whole.
func wireV2Filter(snap *v2.Snapshot, expression string) api.V2Filter {
	out := api.V2Filter{Expression: expression}
	parsed, err := filter.Parse(expression)
	if err != nil {
		out.Error = api.NewOptV2FilterError(wireV2FilterError(err))
		return out
	}
	out.Matches = append([]string{}, snap.Matching(parsed)...)
	return out
}

func wireV2SavedFilters(file v2.FilterFile) api.V2SavedFilters {
	out := api.V2SavedFilters{Entries: make([]api.V2SavedFilter, 0, len(file.Entries))}
	if file.Err != nil {
		out.Error = api.NewOptString(file.Err.Error())
		return out
	}
	out.Version = api.NewOptString(file.Version)
	out.Defaults.Roadmap = optText(file.Defaults[model.Roadmap])
	out.Defaults.Queue = optText(file.Defaults[model.Queue])
	for _, entry := range file.Entries {
		saved := api.V2SavedFilter{Name: entry.Name, Expression: entry.Expression}
		if _, err := v2.ParseSaved(entry.Expression); err != nil {
			saved.Error = api.NewOptV2FilterError(wireV2FilterError(err))
		}
		out.Entries = append(out.Entries, saved)
	}
	return out
}

func wireV2FilterError(err *filter.Error) api.V2FilterError {
	return api.V2FilterError{Column: err.Column, Message: err.Message}
}

// wireV2Suggestions keeps an undeclared list absent and a declared empty
// one present, which the encoder tells apart by nil.
func wireV2Suggestions(vocabulary model.Vocabulary, err error) api.V2Suggestions {
	if err != nil {
		return api.V2Suggestions{Error: api.NewOptString(err.Error())}
	}
	list := func(suggestion model.Suggestion) []string {
		if !suggestion.Declared {
			return nil
		}
		return append([]string{}, suggestion.Values...)
	}
	return api.V2Suggestions{
		Tags: list(vocabulary.Tags), Subsystems: list(vocabulary.Subsystems), Milestones: list(vocabulary.Milestones),
	}
}
