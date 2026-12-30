package session

import "github.com/mukopikmin/sadoku/internal/server/usecase"

type Info struct {
	CanCreateDocuments bool `json:"canCreateDocuments"`
	PullRequest        any  `json:"pullRequest"`
}

func (s *Session) Info() Info {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	return Info{CanCreateDocuments: s.CanCreate, PullRequest: s.PullRequest}
}

func (s *Session) DirectoryStatus() (DirectoryStatus, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if s.directoryStatus == nil {
		return DirectoryStatus{}, usecase.Fail("unimplemented", "Directory status is unavailable.")
	}
	return *s.directoryStatus, nil
}
