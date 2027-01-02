package api

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/query"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

// Service shares preview operations between the REST and Connect handlers.
type Service struct {
	Session            *usecase.Session
	Tags               usecase.Tags
	Instructions       usecase.DocumentNotes
	Memories           usecase.DocumentNotes
	GlobalInstructions usecase.GlobalInstructions
	DocumentFilters    usecase.DocumentFilters
	Queries            *query.Query
}

// ID accepts both numeric REST IDs and the protobuf JSON representation of uint64.
type ID int64

func (id *ID) UnmarshalJSON(b []byte) error {
	n, err := strconv.ParseInt(strings.Trim(string(b), "\""), 10, 64)
	if err != nil {
		return err
	}
	*id = ID(n)
	return nil
}

type TagReference struct {
	ID   ID     `json:"id"`
	Name string `json:"name"`
}
type Input struct {
	ID                ID                    `json:"id"`
	DocumentID        ID                    `json:"documentId"`
	InstructionID     ID                    `json:"instructionId"`
	MemoryID          ID                    `json:"memoryId"`
	CommentID         ID                    `json:"commentId"`
	ReplyID           ID                    `json:"replyId"`
	Content           string                `json:"content"`
	Name              string                `json:"name"`
	BackgroundColor   string                `json:"backgroundColor"`
	Tags              []TagReference        `json:"tags"`
	Body              string                `json:"body"`
	StartLine         int                   `json:"startLine"`
	EndLine           int                   `json:"endLine"`
	Resolved          bool                  `json:"resolved"`
	HeadSHA           string                `json:"headSha"`
	RevisionID        *ID                   `json:"expectedRevisionId"`
	DisplayedMarkdown string                `json:"displayedMarkdown"`
	Tables            []model.TablePosition `json:"tables"`
	TableID           string                `json:"tableId"`
	ColumnWidths      []float64             `json:"columnWidths"`
	CreatedAt         string                `json:"createdAt"`
	IncludeDetails    bool                  `json:"includeDetails"`
	Replacement       *string               `json:"replacement"`
	config.Settings
}

func (s *Service) Invoke(ctx context.Context, operation string, in Input) (any, error) {
	id := int64(in.DocumentID)
	switch operation {
	case "GetSession":
		return s.Session.Info(), nil
	case "GetDirectoryStatus":
		return s.Session.DirectoryStatus()
	case "GetStatistics":
		return s.Queries.Statistics(ctx, in.IncludeDetails)
	case "GetSettings":
		settings, _, err := config.Read()
		return settings, err
	case "UpdateSettings":
		if err := config.Validate(in.Settings, true); err != nil {
			return nil, usecase.Fail("invalid_argument", "Request body must contain valid theme, codeWrap, fontScale, maxDepth, maxFiles, excludedDirectories, markdownExtensions, and showHtmlComments settings.")
		}
		if err := config.Save(in.Settings); err != nil {
			return nil, err
		}
		return in.Settings, nil
	case "GetGitHubAccount":
		return usecase.GitHubAccount(ctx)
	case "ListTags":
		tags, err := s.Queries.ListTags(ctx)
		return map[string]any{"tags": tags}, err
	case "UpdateTag":
		return s.Tags.Update(ctx, int64(in.ID), model.TagPatch{Name: &in.Name, BackgroundColor: &in.BackgroundColor})
	case "DeleteTag":
		return struct{}{}, s.Tags.Delete(ctx, int64(in.ID))
	case "ListGlobalInstructions":
		notes, err := s.Queries.ListGlobalInstructions(ctx)
		return map[string]any{"instructions": notes}, err
	case "CreateGlobalInstruction":
		return s.GlobalInstructions.Create(ctx, in.Content)
	case "UpdateGlobalInstruction":
		return s.GlobalInstructions.Update(ctx, int64(in.InstructionID), in.Content)
	case "DeleteGlobalInstruction":
		return struct{}{}, s.GlobalInstructions.Delete(ctx, int64(in.InstructionID))
	case "GetTableLayouts":
		tables, err := s.Session.ListTableLayouts(ctx, id, in.DisplayedMarkdown, in.Tables)
		return map[string]any{"tables": tables}, err
	case "UpdateTableLayout":
		return s.Session.UpdateTableLayout(ctx, id, in.DisplayedMarkdown, in.TableID, in.ColumnWidths)
	case "ApplySuggestion":
		return s.Session.ApplySuggestion(ctx, id, int64(in.CommentID), in.Replacement)
	case "ListComments":
		return s.Session.ListComments(ctx, id)
	case "CreateComment", "UpdateComment", "DeleteComment", "SetCommentResolution", "CreateReply", "UpdateReply", "DeleteReply":
		input := model.CommentInput{
			CommentID: int64(in.CommentID), ReplyID: int64(in.ReplyID),
			StartLine: in.StartLine, EndLine: in.EndLine, Body: in.Body, ExpectedRevisionID: (*int64)(in.RevisionID),
			Resolved: in.Resolved,
		}
		return s.Session.ChangeComment(ctx, id, operation, input)
	case "ExportCommentToGitHub":
		return s.Session.ExportCommentToGitHub(ctx, usecase.ExportInput{
			DocumentID: id, CommentID: int64(in.CommentID), Body: in.Body, StartLine: in.StartLine, EndLine: in.EndLine,
			CreatedAt: in.CreatedAt, HeadSHA: in.HeadSHA, DisplayedMarkdown: in.DisplayedMarkdown,
		})
	}

	// Keep document membership stable until the operation completes.
	s.Session.Mu.Lock()
	defer s.Session.Mu.Unlock()
	if _, err := s.Session.Find(id); err != nil {
		return nil, err
	}
	switch operation {
	case "ReplaceDocumentTags":
		refs := make([]model.TagReference, len(in.Tags))
		for i, ref := range in.Tags {
			refs[i] = model.TagReference{ID: int64(ref.ID), Name: ref.Name}
		}
		tags, err := s.Tags.ReplaceDocumentTags(ctx, id, refs)
		return map[string]any{"tags": tags}, err
	case "ListInstructions":
		notes, err := s.Instructions.List(ctx, id)
		return map[string]any{"instructions": notes}, err
	case "CreateInstruction":
		return s.Instructions.Create(ctx, id, in.Content)
	case "UpdateInstruction":
		return s.Instructions.Update(ctx, id, int64(in.InstructionID), in.Content)
	case "DeleteInstruction":
		return struct{}{}, s.Instructions.Delete(ctx, id, int64(in.InstructionID))
	case "ListMemories":
		memories, err := s.Memories.List(ctx, id)
		return map[string]any{"memories": memories}, err
	case "DeleteMemory":
		return struct{}{}, s.Memories.Delete(ctx, id, int64(in.MemoryID))
	}
	return nil, usecase.Fail("unimplemented", "Unknown operation.")
}

func decodeInput(b []byte) (Input, error) {
	var in Input
	err := json.Unmarshal(b, &in)
	if err != nil {
		return in, usecase.Fail("invalid_argument", fmt.Sprintf("Invalid request: %s", err))
	}
	return in, nil
}
