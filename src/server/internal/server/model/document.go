package model

import (
	"regexp"
	"strings"
)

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

// CommentTarget identifies a preview document's comment storage by ID
// or, before a GitHub source is registered, by its canonical path.
type CommentTarget struct {
	DocumentID int64
	StorageID  int64
	Source     string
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

var invalidFilename = regexp.MustCompile(`[\\/\x00-\x1f<>:"|?*]`)
var reservedFilename = regexp.MustCompile(`(?i)^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)`)
var invalidDirectoryComponent = regexp.MustCompile(`[\\:\x00-\x1f]`)

// NormalizeNewDocument validates a relative directory and returns the final filename and display title.
func NormalizeNewDocument(directory, filename, titleInput string) (string, *string, error) {
	name := TrimSpace(filename)
	invalid := name == "" || invalidFilename.MatchString(name) || reservedFilename.MatchString(name) || strings.HasSuffix(name, ".")
	if directory != "" {
		for _, part := range strings.Split(directory, "/") {
			if part == "" || part == "." || part == ".." || invalidDirectoryComponent.MatchString(part) {
				invalid = true
				break
			}
		}
	}
	// Preview creation has historically accepted surrounding line breaks.
	title, err := NormalizeDisplayTitle(TrimSpace(titleInput))
	if invalid || err != nil {
		return "", nil, &RuleError{InvalidInput, "Enter a valid filename, directory, and single-line title."}
	}
	if !strings.Contains(name, ".") {
		name += ".md"
	}
	return name, title, nil
}

func HasMarkdownExtension(filename string, extensions []string) bool {
	name := strings.ToLower(filename)
	for _, ext := range extensions {
		if strings.HasSuffix(name, strings.ToLower(ext)) {
			return true
		}
	}
	return false
}
