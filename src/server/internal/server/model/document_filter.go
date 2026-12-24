package model

type DocumentFilter struct {
	ID    int64
	Name  string
	Query string
	Tags  []Tag
}
