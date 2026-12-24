package usecase

import (
	"context"
	"unicode"
	"unicode/utf8"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

func SaveDocumentFilter(ctx context.Context, repo Repository, id int64, name, query string, tagIDs []int64) (int64, error) {
	name, query = model.TrimSpace(name), model.TrimSpace(query)
	if name == "" || utf8.RuneCountInString(name) > 50 {
		return 0, Fail("invalid_argument", "Filter name must contain 1 to 50 characters.")
	}
	for _, char := range name {
		if unicode.IsControl(char) {
			return 0, Fail("invalid_argument", "Filter name must not contain control characters.")
		}
	}
	if query == "" && len(tagIDs) == 0 {
		return 0, Fail("invalid_argument", "Enter a search query or select at least one tag.")
	}
	seen := make(map[int64]struct{}, len(tagIDs))
	for _, tagID := range tagIDs {
		if PositiveID(tagID) != nil {
			return 0, Fail("invalid_argument", "Filter tag IDs must be positive integers.")
		}
		if _, exists := seen[tagID]; exists {
			return 0, Fail("invalid_argument", "Filter tags must be unique.")
		}
		seen[tagID] = struct{}{}
	}
	return repo.SaveDocumentFilter(ctx, id, name, query, tagIDs)
}
