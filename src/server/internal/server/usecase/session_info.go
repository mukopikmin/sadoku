package usecase

type SessionInfo struct {
	CanCreateDocuments bool `json:"canCreateDocuments"`
	PullRequest        any  `json:"pullRequest"`
}

func (s *Session) Info() SessionInfo {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	return SessionInfo{CanCreateDocuments: s.CanCreate, PullRequest: s.PullRequest}
}

func (s *Session) DirectoryStatus() (DirectoryStatus, error) {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if s.directoryStatus == nil {
		return DirectoryStatus{}, Fail("unimplemented", "Directory status is unavailable.")
	}
	return *s.directoryStatus, nil
}
