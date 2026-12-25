package model

type Note struct {
	ID         int64  `json:"id"`
	DocumentID int64  `json:"documentId,omitempty"`
	Content    string `json:"content"`
	CreatedAt  string `json:"createdAt"`
	UpdatedAt  string `json:"updatedAt"`
}

func ValidateNoteContent(content string) error {
	if TrimSpace(content) == "" {
		return &RuleError{InvalidInput, "Content must not be empty."}
	}
	return nil
}
