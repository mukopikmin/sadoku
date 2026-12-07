package model

// DocumentSync tracks the verified baseline and any outstanding operation for
// one external destination. Provider-specific content stays with the caller.
type DocumentSync struct {
	ID                     int64  `json:"mappingId"`
	DocumentID             int64  `json:"documentId"`
	Service                string `json:"service"`
	Target                 string `json:"target"`
	DestinationID          string `json:"destinationId,omitempty"`
	SourceHash             string `json:"sourceHash,omitempty"`
	DestinationHash        string `json:"destinationHash,omitempty"`
	SyncedAt               string `json:"syncedAt,omitempty"`
	Generation             int64  `json:"generation"`
	PendingToken           string `json:"pendingToken,omitempty"`
	PendingSourceHash      string `json:"pendingSourceHash,omitempty"`
	PendingDestinationHash string `json:"pendingDestinationHash,omitempty"`
	CreationName           string `json:"creationName,omitempty"`
	CreationTitle          string `json:"creationTitle,omitempty"`
	PendingOperationID     string `json:"pendingOperationId,omitempty"`
	PendingSince           string `json:"pendingSince,omitempty"`
}

type DocumentSyncKey struct {
	DocumentID int64
	Service    string
	Target     string
}

type DocumentSyncResult struct {
	Status  string        `json:"status"`
	Mapping *DocumentSync `json:"mapping"`
}
