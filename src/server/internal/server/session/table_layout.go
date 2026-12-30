package session

import (
	"context"
	"os"

	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func (s *Session) ListTableLayouts(ctx context.Context, id int64, displayed string, tables []model.TablePosition) ([]model.TableLayout, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	storageID, markdown, err := s.tableSource(ctx, id, displayed)
	if err != nil {
		return nil, err
	}
	return usecase.ListTableLayouts(ctx, s.Repositories.TableLayouts, storageID, markdown, tables)
}

func (s *Session) UpdateTableLayout(ctx context.Context, id int64, displayed, tableID string, widths []float64) (model.TableLayout, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	storageID, markdown, err := s.tableSource(ctx, id, displayed)
	if err != nil {
		return model.TableLayout{}, err
	}
	return s.Repositories.TableLayouts.SaveTableColumnWidths(ctx, storageID, tableID, markdown, widths)
}

// Called with Mu held. The source must still match the displayed table.
func (s *Session) tableSource(ctx context.Context, id int64, displayed string) (int64, string, error) {
	if _, err := s.Find(id); err != nil {
		return 0, "", err
	}
	markdown, err := s.readOutsideLock(ctx, s.Sources[id])
	if os.IsNotExist(err) {
		snapshot, _, snapshotErr := s.Repositories.Revisions.Snapshot(ctx, id)
		if snapshotErr != nil {
			return 0, "", snapshotErr
		}
		if snapshot != nil {
			markdown, err = *snapshot, nil
		}
	}
	if err != nil {
		return 0, "", err
	}
	if markdown != displayed {
		return 0, "", usecase.Fail("aborted", "The document changed. Reload it before changing column widths.")
	}
	storageID, _, err := s.commentStorage(ctx, id, true)
	if err != nil {
		return 0, "", err
	}
	return storageID, markdown, nil
}
