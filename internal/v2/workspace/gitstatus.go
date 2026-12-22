package workspace

import (
	"strings"

	"github.com/michaelquigley/ranger/internal/future"
	"github.com/michaelquigley/ranger/internal/gitstatus"
)

type GitMark struct {
	Staged   bool
	Unstaged bool
	New      bool
}

type ProjectGitStatus struct {
	Known bool
	Dirty bool
	Items map[string]GitMark
	Order GitMark
}

// GitStatus combines path changes for each item and reports the order
// file. status comes from the worktree that holds the files; with none,
// the marks are unknown.
func GitStatus(loc future.Location) ProjectGitStatus {
	var git gitstatus.Status
	if worktree, scope, ok := loc.GitScope(""); ok {
		git = gitstatus.Read(worktree, scope)
	}
	status := ProjectGitStatus{
		Known: git.Known, Dirty: len(git.Paths) != 0,
		Items: map[string]GitMark{},
	}
	order := git.Paths[orderRel]
	status.Order = GitMark{Staged: order.Staged, Unstaged: order.Unstaged, New: order.Untracked}
	for path, change := range git.Paths {
		slug, file, ok := strings.Cut(path, "/")
		if !ok || strings.HasPrefix(slug, ".") {
			continue
		}
		mark := status.Items[slug]
		newIndex := file == "index.md" && change.Untracked
		mark.New = mark.New || newIndex
		mark.Staged = mark.Staged || change.Staged
		mark.Unstaged = mark.Unstaged || change.Unstaged || (change.Untracked && !newIndex)
		status.Items[slug] = mark
	}
	return status
}
