// ranger — your roadmap lives in your repo. the root command is capture;
// subcommands read and gesture over the same convention any hand can.
package main

import (
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"strings"

	"github.com/michaelquigley/df/dl"
	"github.com/michaelquigley/push/build"
	"github.com/michaelquigley/ranger/internal/future"
	v2 "github.com/michaelquigley/ranger/internal/v2/workspace"
	"github.com/michaelquigley/ranger/internal/workspace"
	"github.com/spf13/cobra"
)

func main() {
	dl.Init(logOptions(false))
	if err := newRootCmd().Execute(); err != nil {
		fmt.Fprintf(os.Stderr, "error: %v\n", err)
		os.Exit(1)
	}
}

func newRootCmd() *cobra.Command {
	var verbose bool
	cmd := &cobra.Command{
		Use:           "ranger [title words...]",
		Short:         "ranger - your roadmap lives in your repo",
		Args:          cobra.ArbitraryArgs,
		SilenceUsage:  true,
		SilenceErrors: true,
		PersistentPreRun: func(_ *cobra.Command, _ []string) {
			if verbose {
				dl.Init(logOptions(true))
			}
		},
		RunE: func(_ *cobra.Command, args []string) error {
			return runCapture(args)
		},
	}
	cmd.PersistentFlags().BoolVarP(&verbose, "verbose", "v", false, "enable verbose output")
	cmd.AddCommand(newServeCmd(), newDaemonCmd(), newDesktopCmd(), newListCmd(), newStateCmd(), build.NewVersionCmd("ranger"))
	cmd.AddCommand(v2Commands()...)
	return cmd
}

// logOptions is every command's logging setup; serve --announce-json
// redirects its output to stderr.
func logOptions(verbose bool) *dl.Options {
	opts := dl.DefaultOptions().SetTrimPrefix("github.com/michaelquigley/")
	if verbose {
		opts.SetLevel(slog.LevelDebug)
	}
	return opts
}

// discovered builds a workspace over the root discovered from the working
// directory, with docs/future resolved once for the whole command.
func discovered() (*workspace.Workspace, error) {
	cwd, err := os.Getwd()
	if err != nil {
		return nil, err
	}
	root := workspace.DiscoverRoot(cwd)
	dl.Debugf("workspace root: %s", root)
	loc, err := future.Resolve(root)
	if err != nil {
		return nil, err
	}
	return workspace.New(loc), nil
}

func runCapture(args []string) error {
	w, err := discovered()
	if err != nil {
		return err
	}
	convention, err := v2.Detect(w.Location())
	if err != nil {
		return err
	}
	editor := os.Getenv("RANGER_EDITOR")
	if editor == "" {
		editor = os.Getenv("EDITOR")
	}
	if editor == "" {
		return fmt.Errorf("no editor configured: set RANGER_EDITOR or EDITOR")
	}
	if convention == v2.V2 {
		return runV2Capture(w.Location(), editor, strings.Join(args, " "))
	}

	temp, err := w.CreateDraft(strings.Join(args, " "), "")
	if err != nil {
		return err
	}
	if err := runEditor(editor, temp); err != nil {
		return err
	}

	fin, err := w.FinalizeDraft(temp)
	if err != nil {
		return err
	}
	switch fin.Outcome {
	case workspace.Finalized:
		fmt.Printf("captured %s/%s\n", workspace.RoadmapRel, fin.Filename)
	case workspace.EmptyTitle:
		fmt.Printf("capture canceled (empty title); draft kept at %s\n", fin.TempPath)
	case workspace.EmptySlug:
		fmt.Printf("title reduces to an empty slug; pick a filename and rename by hand: %s\n", fin.TempPath)
	case workspace.Collision:
		fmt.Printf("%s already exists; draft kept at %s\n", fin.DestPath, fin.TempPath)
	}
	return nil
}

// runV2Capture is capture in a v2 project: the draft sits in .ranger/,
// and the item lands as <slug>/index.md, with v1's four outcomes.
func runV2Capture(root future.Location, editor, title string) error {
	if _, err := v2.Load(root); err != nil {
		return err
	}
	temp, err := v2.CreateDraft(root, title, "")
	if err != nil {
		return err
	}
	if err := runEditor(editor, temp); err != nil {
		return err
	}
	fin, err := v2.FinalizeDraft(root, temp)
	if err != nil {
		return err
	}
	switch fin.Outcome {
	case v2.Finalized:
		fmt.Printf("captured %s/%s/index.md\n", v2.FutureRel, fin.Slug)
	case v2.EmptyTitle:
		fmt.Printf("capture canceled (empty title); draft kept at %s\n", fin.TempPath)
	case v2.EmptySlug:
		fmt.Printf("title reduces to an empty slug; pick a directory name and move it by hand: %s\n", fin.TempPath)
	case v2.Collision:
		fmt.Printf("%s already exists; draft kept at %s\n", fin.DestPath, fin.TempPath)
	case v2.Refused:
		fmt.Printf("draft kept at %s: %s\n", fin.TempPath, fin.Reason)
	}
	return nil
}

// runEditor opens the draft in the operator's editor. the draft survives a
// failed editor, and the error names where it is.
func runEditor(editor, temp string) error {
	parts := strings.Fields(editor)
	edit := exec.Command(parts[0], append(parts[1:], temp)...)
	edit.Stdin, edit.Stdout, edit.Stderr = os.Stdin, os.Stdout, os.Stderr
	if err := edit.Run(); err != nil {
		return fmt.Errorf("editor failed (%w); draft kept at %s", err, temp)
	}
	return nil
}
