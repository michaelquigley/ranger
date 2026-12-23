// Package model computes the v2 views, relationships, progress, and flags
// from item facts and the shared order.
package model

import (
	"slices"
	"strings"
)

type State string

const (
	Inbox      State = "inbox"
	Horizon    State = "horizon"
	Pending    State = "pending"
	Building   State = "building"
	Evaluating State = "evaluating"
)

var laneOrder = [...]State{Inbox, Horizon, Pending, Building, Evaluating}

func ParseState(value string) (State, bool) {
	for _, state := range laneOrder {
		if string(state) == value {
			return state, true
		}
	}
	return "", false
}

type LogEntry struct {
	Stamp string
	Note  string
}

type Checklist struct {
	Open  int
	Total int
}

type Item struct {
	Title   string
	TitleOK bool
	State   State
	Created string
	Since   string
	Tags    []string
	// Slots holds each declared slot the item gives a readable value, by
	// name. a slot that takes one value has one entry.
	Slots     map[string][]string
	Log       []LogEntry
	Includes  []Target
	Requires  []Target
	BlockedOn []Target
	Needs     []string

	Checklist   Checklist
	BodyTargets []string
	Diagnostics []string
	// Document is set when the frontmatter cannot be read as a mapping at
	// all; FieldErrors names each editor field present but unreadable.
	Document    *DocumentError
	FieldErrors []FieldError

	HasDesign bool
	Plan      *Plan
	PlanError string
	Stages    map[string]Stage
}

// DocumentReason sorts a frontmatter that cannot be read as a mapping.
type DocumentReason string

const (
	// Fence is a missing opening fence or one never closed.
	Fence DocumentReason = "fence"
	// Syntax is YAML that does not parse.
	Syntax DocumentReason = "syntax"
	// NotMapping is YAML whose root is not a mapping.
	NotMapping DocumentReason = "not_mapping"
	// Alias is YAML refused for an anchor or alias.
	Alias DocumentReason = "alias"
)

type DocumentError struct {
	Reason  DocumentReason
	Message string
}

// FieldError is one present but unreadable field. Source is display
// context: the field's lines as written, or the key's one line when that
// line does not begin with the plain key (a flow mapping or a quoted key).
type FieldError struct {
	Field   string
	Source  string
	Message string
}

// Suggestion is a project's list of tags. an undeclared list differs from a
// declared empty one.
type Suggestion struct {
	Declared bool
	Values   []string
}

// Slot is a field a project declares: one string, or with Many a list of
// them. Values are suggestions, and an item can hold any other.
type Slot struct {
	Name   string
	Many   bool
	Values []string
}

// Vocabulary is what a project says its items can carry beside the core
// fields.
type Vocabulary struct {
	Tags  Suggestion
	Slots []Slot
}

func (v Vocabulary) Slot(name string) (Slot, bool) {
	for _, slot := range v.Slots {
		if slot.Name == name {
			return slot, true
		}
	}
	return Slot{}, false
}

// Over lays v on base. a declared tags list replaces base's, and so does a
// slot of the same name, whole and in its place.
func (v Vocabulary) Over(base Vocabulary) Vocabulary {
	out := Vocabulary{Tags: base.Tags, Slots: slices.Clone(base.Slots)}
	if v.Tags.Declared {
		out.Tags = v.Tags
	}
	for _, slot := range v.Slots {
		at := slices.IndexFunc(out.Slots, func(s Slot) bool { return s.Name == slot.Name })
		if at < 0 {
			out.Slots = append(out.Slots, slot)
		} else {
			out.Slots[at] = slot
		}
	}
	return out
}

func (i Item) Lane() State {
	if i.State == "" {
		return Inbox
	}
	return i.State
}

type Plan struct {
	Mercurius string
	Stages    []string
}

type StageStatus string

const (
	Started StageStatus = "started"
	Built   StageStatus = "built"
)

type Stage struct {
	Title    string
	Status   StageStatus
	Terminus string
	Needs    []string
	Accepted string
	Error    string
}

type Target struct {
	Project string
	Slug    string
}

func ParseTarget(value string) (Target, bool) {
	project, slug, crossProject := strings.Cut(value, ":")
	if !crossProject {
		return Target{Slug: value}, value != ""
	}
	return Target{Project: project, Slug: slug}, project != "" && slug != ""
}

func (t Target) String() string {
	if t.Project == "" {
		return t.Slug
	}
	return t.Project + ":" + t.Slug
}

type Relation string

const (
	Includes  Relation = "includes"
	Requires  Relation = "requires"
	BlockedOn Relation = "blocked_on"
	BodyLink  Relation = "body"
)

type Link struct {
	From     string
	Relation Relation
	Target   Target
}
