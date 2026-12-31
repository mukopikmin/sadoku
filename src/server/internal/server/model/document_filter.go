package model

// SavedDocumentFilterID identifies the single saved filter for all document lists in a database.
const SavedDocumentFilterID = 1

type DocumentFilter struct {
	Query string
	Tags  []Tag
}
