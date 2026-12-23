package filter_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/v2/document"
	"github.com/michaelquigley/ranger/internal/v2/filter"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// state:inbox is the lane, where an item with no usable state also shows.
// has:state and no:state ask what the item itself says.
func TestStatePresenceIsTheItemsOwn(t *testing.T) {
	collection := map[string]string{
		"assigned": "state: inbox\n",
		"invalid":  "state: someday\n",
		"missing":  "",
		"pending":  "state: pending\n",
	}
	for _, tt := range []struct{ expression, want string }{
		{"state:inbox", "assigned invalid missing"},
		{"state:inbox has:state", "assigned"},
		{"has:state", "assigned pending"},
		{"no:state", "invalid missing"},
	} {
		parsed, err := filter.Parse(tt.expression, model.Vocabulary{})
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		for slug, state := range collection {
			item, body := document.ParseItem([]byte("---\ntitle: "+slug+"\n"+state+"created: 2026-12-22\n---\n"), slug, model.Vocabulary{})
			if parsed.Match(filter.Subject{Item: item, Body: body, Summary: &model.ItemSummary{}}) {
				got = append(got, slug)
			}
		}
		slices.Sort(got)
		if strings.Join(got, " ") != tt.want {
			t.Errorf("%s = %q, want %q", tt.expression, got, tt.want)
		}
	}
}
