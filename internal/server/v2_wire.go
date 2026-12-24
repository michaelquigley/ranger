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

func wireV2Summary(item v2.Item, summary *model.ItemSummary, vocabulary model.Vocabulary, git api.OptV2GitMark) api.V2ItemSummary {
	checklist := item.Checklist()
	out := api.V2ItemSummary{
		Title: item.Title, State: api.V2State(item.Lane()), Hash: item.Hash,
		Created: optText(item.Created), Since: optText(item.Since),
		Tags:      append([]string{}, item.Tags...),
		Slots:     make(api.V2ItemSummarySlots, len(item.Slots)),
		Checklist: api.V2Checklist{Open: checklist.Open, Total: checklist.Total},
		Needs:     wireV2Needs(summary.Needs), Flags: wireV2Flags(summary.Flags), Git: git,
	}
	for name, values := range item.Slots {
		out.Slots[name] = append([]string{}, values...)
	}
	out.UnreadableFields = unreadableFields(item, vocabulary)
	if summary.Progress.Position != "" {
		out.Progress = api.NewOptV2Progress(wireV2Progress(summary.Progress))
	}
	return out
}

// unreadableFields names what a structured edit of the item would refuse: the
// fields that do not read, or all of them when the file or its frontmatter
// does not.
func unreadableFields(item v2.Item, vocabulary model.Vocabulary) []string {
	var names []string
	if item.Raw == nil || item.Document != nil {
		names = append(names, "tags")
		for _, slot := range vocabulary.Slots {
			names = append(names, slot.Name)
		}
		return names
	}
	for _, field := range item.FieldErrors {
		names = append(names, field.Field)
	}
	return names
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
		out = append(out, wf)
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
	parsed, err := filter.Parse(expression, snap.Vocabulary)
	if err != nil {
		out.Error = api.NewOptV2FilterError(wireV2FilterError(err))
		return out
	}
	out.Matches = append([]string{}, snap.Matching(parsed)...)
	out.Fields = append([]string{}, parsed.Fields...)
	out.Hide = parsed.Hide
	return out
}

func wireV2SavedFilters(file v2.FilterFile, vocabulary model.Vocabulary) api.V2SavedFilters {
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
		if _, err := v2.ParseSaved(entry.Expression, vocabulary); err != nil {
			saved.Error = api.NewOptV2FilterError(wireV2FilterError(err))
		}
		out.Entries = append(out.Entries, saved)
	}
	return out
}

func wireV2FilterError(err *filter.Error) api.V2FilterError {
	return api.V2FilterError{Column: err.Column, Message: err.Message}
}

// wireV2Vocabulary leaves an undeclared tags list absent and sends a declared
// empty one, which the encoder tells apart by nil.
func wireV2Vocabulary(snap *v2.Snapshot) api.V2Vocabulary {
	out := api.V2Vocabulary{
		Slots:    make([]api.V2Slot, 0, len(snap.Vocabulary.Slots)),
		Problems: append([]string{}, snap.VocabularyProblems...),
	}
	if tags := snap.Vocabulary.Tags; tags.Declared {
		out.Tags = append([]string{}, tags.Values...)
	}
	for _, slot := range snap.Vocabulary.Slots {
		out.Slots = append(out.Slots, api.V2Slot{Name: slot.Name, Many: slot.Many, Values: append([]string{}, slot.Values...)})
	}
	return out
}
