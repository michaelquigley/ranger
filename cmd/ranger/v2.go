package main

import (
	"fmt"
	"io"
	"maps"
	"slices"
	"strings"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/future"
	"github.com/michaelquigley/ranger/internal/v2/document"
	"github.com/michaelquigley/ranger/internal/v2/filter"
	"github.com/michaelquigley/ranger/internal/v2/model"
	"github.com/michaelquigley/ranger/internal/v2/workspace"
	"github.com/spf13/cobra"
)

func v2Commands() []*cobra.Command {
	return []*cobra.Command{
		newViewCommand(model.Roadmap, "show every v2 item by lane, in lifecycle order"),
		newViewCommand(model.Queue, "show every v2 item by lane, work awaiting evaluation first"),
		newV2Command("needs", "show requests and stages waiting for acceptance", cobra.NoArgs,
			func(out io.Writer, project loaded, _ []string) error {
				printNeeds(out, project.Project.Needs)
				return nil
			}),
		newV2Command("show <item>", "show a v2 item by its directory name", cobra.ExactArgs(1),
			func(out io.Writer, project loaded, args []string) error {
				return printItem(out, project.Snapshot, args[0])
			}),
		newV2Command("metadata", "show the fields and suggestions this project's items can use", cobra.NoArgs,
			func(out io.Writer, project loaded, _ []string) error {
				text := document.FormatMetadata(project.Vocabulary)
				if text == "" {
					text = "# nothing is declared. tags are free-form\n"
				}
				fmt.Fprint(out, text)
				return nil
			}),
		newV2Command("flags", "show v2 item and order flags", cobra.NoArgs,
			func(out io.Writer, project loaded, _ []string) error {
				printFlags(out, project.Project.Flags)
				return nil
			}),
	}
}

func newViewCommand(name model.ViewName, short string) *cobra.Command {
	var expression, saved string
	var cmd *cobra.Command
	cmd = newV2Command(string(name), short, cobra.NoArgs,
		func(out io.Writer, project loaded, _ []string) error {
			parsed, problem := filter.Parse(expression, project.Vocabulary)
			if problem != nil {
				return fmt.Errorf("--filter %w", problem)
			}
			if cmd.Flags().Changed("saved") {
				var err error
				if parsed, err = workspace.LoadFilters(project.loc).Expression(saved, project.Vocabulary); err != nil {
					return err
				}
			}
			printView(out, project, name, parsed)
			return nil
		})
	cmd.Flags().StringVar(&expression, "filter", "", "select items and, after a |, list fields and lane options, such as 'tag:defect | tags progress hide:inbox'")
	cmd.Flags().StringVar(&saved, "saved", "", "show the items and the fields of a filter saved under this name")
	cmd.MarkFlagsMutuallyExclusive("filter", "saved")
	return cmd
}

// loaded is a fresh snapshot and where it came from, for the one status
// call the lane views make.
type loaded struct {
	*workspace.Snapshot
	loc future.Location
}

func newV2Command(use, short string, args cobra.PositionalArgs,
	render func(io.Writer, loaded, []string) error) *cobra.Command {
	return &cobra.Command{
		Use: use, Short: short, Args: args,
		RunE: func(cmd *cobra.Command, args []string) error {
			w, err := discovered()
			if err != nil {
				return err
			}
			convention, err := workspace.Detect(w.Location())
			if err != nil {
				return err
			}
			if convention != workspace.V2 {
				return fmt.Errorf("ranger %s requires a v2 project (this project uses v1)", cmd.Name())
			}
			snapshot, err := workspace.Load(w.Location())
			if err != nil {
				return err
			}
			for _, problem := range snapshot.VocabularyProblems {
				fmt.Fprintf(cmd.ErrOrStderr(), "vocabulary: %s\n", problem)
			}
			return render(cmd.OutOrStdout(), loaded{snapshot, w.Location()}, args)
		},
	}
}

// printOrder says what the shared order file is, when there is anything to
// say: unreadable, not written, or uncommitted in git.
func printOrder(out io.Writer, project loaded) {
	if err := project.Order.Err; err != nil {
		fmt.Fprintf(out, "order: cannot be read, lanes run by date: %v\n", err)
		return
	}
	git := workspace.GitStatus(project.loc).Order
	var marks []string
	for _, mark := range []struct {
		set  bool
		name string
	}{{git.New, "new"}, {git.Staged, "staged"}, {git.Unstaged, "unstaged"}} {
		if mark.set {
			marks = append(marks, mark.name)
		}
	}
	if project.Order.Version == shared.VersionAbsent {
		marks = append([]string{"not written, lanes run by date"}, marks...)
	}
	if len(marks) > 0 {
		fmt.Fprintf(out, "order: .ranger/order.yaml: %s\n", strings.Join(marks, ", "))
	}
}

// printView lists the items the expression selects with the fields it lists,
// each lane in the order the whole project gives it.
func printView(out io.Writer, project loaded, name model.ViewName, expression filter.Expression) {
	matching, lanes := project.Matching(expression), project.Project.Roadmap
	if name == model.Queue {
		lanes = project.Project.Queue
	}
	printOrder(out, project)
	shown := false
	for _, lane := range lanes {
		if lane.State == model.Inbox && slices.Contains(expression.Hide, "inbox") {
			continue
		}
		items := slices.DeleteFunc(slices.Clone(lane.Items), func(slug string) bool {
			return !slices.Contains(matching, slug)
		})
		if len(items) == 0 {
			continue
		}
		shown = true
		fmt.Fprintf(out, "%s:\n", lane.State)
		for _, slug := range items {
			fmt.Fprintf(out, "  - %s\n", strings.Join(itemLines(project.Snapshot, slug, expression.Fields), "\n    "))
		}
	}
	switch {
	case shown:
	case len(matching) > 0:
		fmt.Fprintln(out, "no visible items")
	case len(project.Items) > 0:
		fmt.Fprintln(out, "no matching items")
	default:
		fmt.Fprintln(out, "no items")
	}
}

// itemLines is an item's title and its fields, in the order they are listed.
// tags and slots share the title's line until progress or curation, which take
// lines of their own.
func itemLines(snapshot *workspace.Snapshot, slug string, fields []string) []string {
	item, summary := snapshot.Items[slug], snapshot.Project.Items[slug]
	lines := []string{v2ItemLabel(slug, item.Title)}
	if len(summary.Flags) > 0 {
		lines[0] += " [flagged]"
	}
	short := func(text string) {
		if len(lines) == 1 {
			lines[0] += " [" + text + "]"
		} else {
			lines = append(lines, "["+text+"]")
		}
	}
	for _, field := range fields {
		switch field {
		case "tags":
			if len(item.Tags) > 0 {
				short(strings.Join(item.Tags, ", "))
			}
		case "progress":
			if summary.Progress.Position != "" {
				lines = append(lines, progressLabel(summary.Progress))
			}
			if count := item.Checklist(); count.Total > 0 {
				lines = append(lines, fmt.Sprintf("%d open of %d", count.Open, count.Total))
			}
		case "curation":
			for _, need := range summary.Needs {
				lines = append(lines, needLabel(need))
			}
		default:
			if values := item.Slots[field]; len(values) > 0 {
				short(field + ": " + strings.Join(values, ", "))
			}
		}
	}
	return lines
}

// printLink names a linked item with the lane it is in now.
func printLink(out io.Writer, label, slug string, snapshot *workspace.Snapshot) {
	item, ok := snapshot.Items[slug]
	if !ok {
		fmt.Fprintf(out, "%s: %s [missing]\n", label, slug)
		return
	}
	fmt.Fprintf(out, "%s: %s [%s]\n", label, v2ItemLabel(slug, item.Title), item.Lane())
}

func v2ItemLabel(slug, title string) string {
	if title == "" || title == slug {
		return slug
	}
	return fmt.Sprintf("%s (%s)", title, slug)
}

func progressLabel(progress model.Progress) string {
	label := string(progress.Position)
	switch progress.Position {
	case model.PlanInReview:
		label = "plan in review"
	case model.Ready:
		label = "ready to hand off"
	case model.NoStages:
		label = "no stages listed"
	case model.Complete:
		label = "all stages accepted"
	case model.CurrentStage:
		label = fmt.Sprintf("stage %d of %d (%s)", progress.Number, progress.Total, progress.Stage)
		if progress.Status != "" {
			label += ": " + string(progress.Status)
		}
	}
	if progress.Verdict.Value != "" {
		label += fmt.Sprintf(" [%s: %s]", progress.Verdict.Broker, progress.Verdict.Value)
	}
	return label
}

func needLabel(need model.Need) string {
	request := need.Request
	if need.Acceptance {
		request = "awaiting acceptance"
	}
	if need.Stage != "" {
		return need.Stage + ": " + request
	}
	return request
}

func printNeeds(out io.Writer, needs []model.Need) {
	if len(needs) == 0 {
		fmt.Fprintln(out, "nothing needs you")
	}
	for _, need := range needs {
		fmt.Fprintf(out, "%s: %s\n", need.Item, needLabel(need))
	}
}

func printFlags(out io.Writer, flags []model.Flag) {
	if len(flags) == 0 {
		fmt.Fprintln(out, "no flags")
	}
	for _, flag := range flags {
		owner := flag.Item
		if owner == "" {
			owner = fmt.Sprintf(".ranger/order.yaml:%d", flag.Line)
		}
		fmt.Fprintf(out, "%s: %s\n", owner, flagLabel(flag))
	}
}

func flagLabel(flag model.Flag) string {
	switch flag.Kind {
	case model.StillBuilding:
		return "all stages accepted, still building"
	case model.MissingLink:
		return "link to missing item " + flag.Target
	case model.MissingOrderItem:
		return "missing item " + flag.Target
	case model.SlugMismatch:
		return "directory name differs from title slug " + flag.Target
	case model.MissingStage:
		return "missing stage " + flag.Target
	case model.UnlistedStage:
		return "stage not listed in plan: " + flag.Target
	case model.UnreadableStage:
		return fmt.Sprintf("unreadable stage %s: %s", flag.Target, flag.Diagnostic)
	case model.UnreadablePlan:
		return "unreadable plan: " + flag.Diagnostic
	default:
		return "malformed index.md: " + flag.Diagnostic
	}
}

func printItem(out io.Writer, snapshot *workspace.Snapshot, slug string) error {
	item, ok := snapshot.Items[slug]
	if !ok {
		return fmt.Errorf("no item named %s", slug)
	}
	summary := snapshot.Project.Items[slug]
	fmt.Fprintln(out, v2ItemLabel(slug, item.Title))
	fmt.Fprintf(out, "state: %s\n", item.Lane())
	fields := []struct{ name, value string }{
		{"created", item.Created}, {"since", item.Since}, {"tags", strings.Join(item.Tags, ", ")},
	}
	for _, slot := range snapshot.Vocabulary.Slots {
		fields = append(fields, struct{ name, value string }{slot.Name, strings.Join(item.Slots[slot.Name], ", ")})
	}
	for _, field := range fields {
		if field.value != "" {
			fmt.Fprintf(out, "%s: %s\n", field.name, field.value)
		}
	}
	for _, entry := range item.Log {
		fmt.Fprintf(out, "log: %s %s\n", entry.Stamp, entry.Note)
	}
	if count := item.Checklist(); count.Total > 0 {
		fmt.Fprintf(out, "%d open of %d\n", count.Open, count.Total)
	}
	if body := strings.TrimSpace(item.Body); body != "" {
		fmt.Fprintf(out, "\n%s\n\n", body)
	}
	for _, linked := range summary.LinksOut {
		printLink(out, "links to", linked, snapshot)
	}
	for _, linked := range summary.LinksIn {
		printLink(out, "linked from", linked, snapshot)
	}
	if summary.Progress.Position != "" {
		fmt.Fprintf(out, "progress: %s\n", progressLabel(summary.Progress))
	}
	printPlan(out, item)
	for _, need := range summary.Needs {
		fmt.Fprintf(out, "needs: %s\n", needLabel(need))
	}
	for _, file := range item.Files {
		fmt.Fprintf(out, "file: %s\n", file)
	}
	if len(summary.Flags) > 0 {
		printFlags(out, summary.Flags)
	}
	return nil
}

func printPlan(out io.Writer, item workspace.Item) {
	var listed []string
	if item.Plan != nil {
		listed = item.Plan.Stages
		fmt.Fprintln(out, "plan:")
		if item.Plan.Mercurius != "" {
			fmt.Fprintf(out, "  mercurius: %s\n", item.Plan.Mercurius)
		}
		for i, name := range listed {
			printStage(out, fmt.Sprintf("  %d.", i+1), name, item.Stages)
		}
	}
	for _, name := range slices.Sorted(maps.Keys(item.Stages)) {
		if !slices.Contains(listed, name) {
			printStage(out, "stage:", name, item.Stages)
		}
	}
}

func printStage(out io.Writer, label, name string, stages map[string]model.Stage) {
	stage, exists := stages[name]
	fmt.Fprintf(out, "%s %s\n", label, v2ItemLabel(name, stage.Title))
	switch {
	case !exists:
		fmt.Fprintln(out, "    missing stage")
	case stage.Error != "":
		fmt.Fprintf(out, "    unreadable stage: %s\n", stage.Error)
	default:
		for _, fact := range []struct{ name, value string }{
			{"status", string(stage.Status)}, {"terminus", stage.Terminus}, {"accepted", stage.Accepted},
		} {
			if fact.value != "" {
				fmt.Fprintf(out, "    %s: %s\n", fact.name, fact.value)
			}
		}
	}
}
