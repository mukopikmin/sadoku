package model

import "strings"

type Document struct {
	ID              int64            `json:"id"`
	FilePath        string           `json:"filePath,omitempty"`
	RelativePath    string           `json:"relativePath"`
	Title           string           `json:"title"`
	DisplayTitle    *string          `json:"displayTitle,omitempty"`
	Deleted         bool             `json:"deleted"`
	Tags            []Tag            `json:"tags"`
	CommentProgress *CommentProgress `json:"commentProgress,omitempty"`
}

type CommentProgress struct {
	Total    int64 `json:"total"`
	Resolved int64 `json:"resolved"`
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

// NormalizeDisplayTitle returns nil for a title that clears the display override.
func NormalizeDisplayTitle(value string) (*string, error) {
	if strings.ContainsAny(value, "\r\n\x00") {
		return nil, &RuleError{InvalidInput, "Enter a single-line title."}
	}
	title := TrimSpace(value)
	if title == "" {
		return nil, nil
	}
	return &title, nil
}

func ValidateDocumentTagCount(count int) error {
	if count > 20 {
		return &RuleError{InvalidInput, "A document can have at most 20 tags."}
	}
	return nil
}
