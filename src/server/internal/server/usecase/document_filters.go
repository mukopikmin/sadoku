package usecase

import (
	"context"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

func SaveDocumentFilter(ctx context.Context, repo Repository, query string, tagIDs []int64) error {
	query = model.TrimSpace(query)
	if query == "" && len(tagIDs) == 0 {
		return Fail("invalid_argument", "Enter a search query or select at least one tag.")
	}
	seen := make(map[int64]struct{}, len(tagIDs))
	for _, tagID := range tagIDs {
		if PositiveID(tagID) != nil {
			return Fail("invalid_argument", "Filter tag IDs must be positive integers.")
		}
		if _, exists := seen[tagID]; exists {
			return Fail("invalid_argument", "Filter tags must be unique.")
		}
		seen[tagID] = struct{}{}
	}
	return repo.SaveDocumentFilter(ctx, query, tagIDs)
}
