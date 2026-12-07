package model

// DocumentSync is the last verified sync of a source to one destination.
type DocumentSync struct {
	ID              int64  `json:"id"`
	DocumentID      int64  `json:"documentId"`
	Service         string `json:"service"`
	Target          string `json:"target"`
	DestinationID   string `json:"destinationId"`
	SourceHash      string `json:"sourceHash"`
	DestinationHash string `json:"destinationHash"`
	SyncedAt        string `json:"syncedAt"`
	Generation      int64  `json:"generation"`
}

type DocumentSyncFilter struct {
	DocumentID int64
	Service    string
	Target     string
}
