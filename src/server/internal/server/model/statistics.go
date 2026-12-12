package model

type CommentCount struct {
	Human uint64 `json:"human"`
	Bot   uint64 `json:"bot"`
}

type DatabaseStatistics struct {
	DocumentCount uint64                     `json:"documentCount"`
	CommentCount  CommentCount               `json:"commentCount"`
	DatabaseSize  *int64                     `json:"databaseSize,omitempty"`
	Details       *DatabaseStatisticsDetails `json:"details,omitempty"`
}

type DatabaseStatisticsDetails struct {
	ResolvedThreadCount                 uint64       `json:"resolvedThreadCount"`
	ReplyCount                          CommentCount `json:"replyCount"`
	RevisionCount                       uint64       `json:"revisionCount"`
	DocumentsWithCommentsCount          uint64       `json:"documentsWithCommentsCount"`
	DocumentsWithUnresolvedThreadsCount uint64       `json:"documentsWithUnresolvedThreadsCount"`
}
