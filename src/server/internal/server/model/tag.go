package model

import (
	"unicode"
	"unicode/utf8"
)

type Tag struct {
	ID              int64  `json:"id"`
	Name            string `json:"name"`
	BackgroundColor string `json:"backgroundColor"`
	DocumentCount   int64  `json:"documentCount"`
	CreatedAt       string `json:"createdAt,omitempty"`
	UpdatedAt       string `json:"updatedAt,omitempty"`
}

type TagPatch struct {
	Name, BackgroundColor *string
}

type TagReference struct {
	ID   int64
	Name string
}

func ValidateTagName(value string) error {
	name := TrimSpace(value)
	if name == "" {
		return &RuleError{InvalidInput, "Tag name must not be empty."}
	}
	for _, r := range name {
		if unicode.IsControl(r) {
			return &RuleError{InvalidInput, "Tag name must not contain control characters."}
		}
	}
	if utf8.RuneCountInString(name) > 50 {
		return &RuleError{InvalidInput, "Tag name must not exceed 50 characters."}
	}
	return nil
}
