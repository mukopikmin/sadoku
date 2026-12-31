package model

// DocumentSync is the last verified sync of a source to one destination.
type DocumentSync struct {
	ID              int64  `json:"id"`
	DocumentID      int64  `json:"documentId"`
	URL             string `json:"url"`
	SourceHash      string `json:"sourceHash"`
	DestinationHash string `json:"destinationHash"`
	SyncedAt        string `json:"syncedAt"`
	Generation      int64  `json:"generation"`
}

type DocumentSyncFilter struct {
	DocumentID int64
	URL        string
}

type DocumentSyncEvent struct {
	ID       int64
	URL      string
	SyncedAt string
}
