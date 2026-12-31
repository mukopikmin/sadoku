package usecase

import (
	"context"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/model"
)

// SubscribeInvalidation observes remote session refreshes without polling.
// A buffered signal coalesces refreshes while a slow client is writing an event.
func (s *Session) SubscribeInvalidation() (<-chan struct{}, func()) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if s.invalidations == nil {
		s.invalidations = map[chan struct{}]struct{}{}
	}
	updates := make(chan struct{}, 1)
	s.invalidations[updates] = struct{}{}
	return updates, func() {
		s.Mu.Lock()
		defer s.Mu.Unlock()
		delete(s.invalidations, updates)
	}
}

func (s *Session) Invalidate() {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	for updates := range s.invalidations {
		select {
		case updates <- struct{}{}:
		default:
		}
	}
}

type WatchPaths struct {
	Markdown string
	Comments string
}

// WatchPaths resolves local paths for one document, or the notification directory
// for the entire preview when id is zero.
func (s *Session) WatchPaths(ctx context.Context, id int64) (WatchPaths, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if id == 0 {
		directory, err := s.Repositories.CommentNotifications.CommentsNotificationDirectory(ctx)
		return WatchPaths{Comments: directory}, err
	}
	if _, err := s.Find(id); err != nil {
		return WatchPaths{}, err
	}
	source := s.Sources[id]
	identity, _, remote := Source(source)
	notification, err := s.Repositories.CommentNotifications.CommentsNotificationSourcePath(ctx, identity)
	paths := WatchPaths{Comments: notification}
	if !remote {
		paths.Markdown = source
	}
	return paths, err
}

func (s *Session) IsCommentNotification(name string) bool {
	hash, ok := strings.CutSuffix(name, ".changed")
	if !ok {
		return false
	}
	s.Mu.Lock()
	defer s.Mu.Unlock()
	for _, source := range s.Sources {
		identity, _, _ := Source(source)
		if model.HashSource(identity) == hash {
			return true
		}
	}
	return false
}
