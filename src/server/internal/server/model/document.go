package model

type Document struct {
	ID           int64   `json:"id"`
	FilePath     string  `json:"filePath,omitempty"`
	RelativePath string  `json:"relativePath"`
	Title        string  `json:"title"`
	DisplayTitle *string `json:"displayTitle,omitempty"`
	Deleted      bool    `json:"deleted"`
	Tags         []Tag   `json:"tags"`
}

type RegisteredDocument struct {
	Document
	HasSnapshot bool
}

type Revision struct {
	ID               int64   `json:"id"`
	RecordedAt       string  `json:"recordedAt"`
	Markdown         string  `json:"markdown"`
	PreviousMarkdown *string `json:"previousMarkdown,omitempty"`
}
