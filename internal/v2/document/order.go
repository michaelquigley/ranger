package document

import (
	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// Order is the shared order file as read: one slug per entry, in file order.
type Order struct {
	Entries []model.OrderEntry
	Flow    bool
}

func ParseOrder(raw []byte) (Order, error) {
	entries, flow, err := shared.ParseSequence(raw, shared.DirectValues)
	if err != nil {
		return Order{}, err
	}
	order := Order{Flow: flow}
	for _, entry := range entries {
		order.Entries = append(order.Entries, model.OrderEntry{Slug: entry.Value, Line: entry.Line})
	}
	return order, nil
}
