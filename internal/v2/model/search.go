package model

type SearchCriteria struct {
	Q         string
	Kind      string
	Tag       string
	Subsystem string
	Milestone string
}

type SavedSearch struct {
	Name     string
	Criteria SearchCriteria
}
