package model

import (
	"regexp"
	"strings"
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

func NormalizeTagName(value string) (string, error) {
	name := TrimSpace(value)
	if name == "" {
		return "", &RuleError{InvalidInput, "Tag name must not be empty."}
	}
	for _, r := range name {
		if unicode.IsControl(r) {
			return "", &RuleError{InvalidInput, "Tag name must not contain control characters."}
		}
	}
	if utf8.RuneCountInString(name) > 50 {
		return "", &RuleError{InvalidInput, "Tag name must not exceed 50 characters."}
	}
	return name, nil
}

const DefaultTagBackgroundColor = "#718096"

var tagColorPattern = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

func NormalizeTagBackgroundColor(color string) (string, error) {
	if !tagColorPattern.MatchString(color) {
		return "", &RuleError{InvalidInput, "Tag background color must be a hexadecimal RGB color."}
	}
	return strings.ToLower(color), nil
}
