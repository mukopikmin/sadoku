package usecase

// SessionRepositories groups the persistence dependencies used by a preview session.
type SessionRepositories struct {
	Documents            DocumentRepository
	Revisions            RevisionRepository
	Comments             CommentRepository
	CommentNotifications CommentNotificationRepository
	TableLayouts         TableLayoutRepository
	Tags                 TagRepository
}
