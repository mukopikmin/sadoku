package cli

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/mukopikmin/sadoku/internal/server/db"
	"github.com/mukopikmin/sadoku/internal/server/model"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
	"github.com/spf13/cobra"
)

func commentError(err error, in model.CommentInput) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, model.ErrCommentRange) {
		return fmt.Errorf("Comment range does not exist.")
	}
	switch err.Error() {
	case "Comment not found.":
		return fmt.Errorf("Comment not found: %d", in.CommentID)
	case "Reply not found.":
		return fmt.Errorf("Reply not found: %d", in.ReplyID)
	case "Review requests require a bot author.":
		return fmt.Errorf("Review requests require a bot reply.")
	}
	return err
}
func readCLI(ctx context.Context, source string) (string, error) {
	markdown, err := usecase.ReadMarkdown(ctx, source)
	if errors.Is(err, os.ErrNotExist) {
		return "", fmt.Errorf("No such file or directory (os error 2): readfile '%s'", source)
	}
	return markdown, err
}
func (c *commandLine) runComments(cmd *cobra.Command, _ []string, data commandDatabase) error {
	ctx, out := cmd.Context(), cmd.OutOrStdout()
	doc, err := c.selectDocument(ctx, data, true)
	if err != nil {
		return err
	}
	id := doc.ID
	source := doc.FilePath
	if c.has("source") {
		_, source, _ = usecase.Source(c.value("source"))
	}
	comments, err := data.repo.ReadComments(ctx, id)
	if err != nil {
		return err
	}
	operation := cmd.Name()
	if operation == "list" {
		markdown, err := readCLI(ctx, source)
		if err != nil {
			return err
		}
		changed := comments.SourceSnapshot == nil || *comments.SourceSnapshot != markdown
		formats := map[int64]string{}
		for _, c := range comments.Comments {
			formats[c.ID] = "ListComments"
			if changed && comments.SourceSnapshot != nil {
				if c.Stale {
					formats[c.ID] = "ListCommentsStale"
				} else if !c.SourceDeleted {
					formats[c.ID] = "ListCommentsRebased"
				}
			}
		}
		comments = model.ResolveComments(comments, markdown)
		if changed && len(comments.Comments) > 0 {
			if err = data.repo.SaveComments(ctx, id, comments); err != nil {
				return err
			}
		}
		list := []object{}
		for _, c := range comments.Comments {
			list = append(list, commentOutput(c, formats[c.ID]))
		}
		return printJSON(out, object{{"comments", list}, {"filePath", comments.FilePath}})
	}
	in := model.CommentInput{Body: c.value("body"), AsBot: c.on("as-bot"), RequestReview: c.on("request-review")}
	op := ""
	markdown := ""
	if comments.SourceSnapshot != nil {
		markdown = *comments.SourceSnapshot
	}
	if operation == "resolve" || operation == "reopen" {
		wanted := map[int64]bool{}
		for _, n := range c.ids {
			wanted[n] = true
		}
		known := map[int64]bool{}
		for _, c := range comments.Comments {
			known[c.ID] = true
		}
		missing := []string{}
		for _, n := range c.ids {
			if !known[n] {
				missing = append(missing, strconv.FormatInt(n, 10))
			}
		}
		if len(missing) > 0 {
			return fmt.Errorf("Comment not found: %s", strings.Join(missing, ", "))
		}
		wasResolved := map[int64]bool{}
		for _, c := range comments.Comments {
			wasResolved[c.ID] = c.ResolvedAt != nil
		}
		now := db.Now()
		edits := make([]model.CommentEdit, 0, len(wanted))
		for _, c := range comments.Comments {
			if wanted[c.ID] {
				var edit model.CommentEdit
				comments, edit, err = model.ChangeComment("SetCommentResolution", comments, model.CommentInput{CommentID: c.ID, Resolved: operation == "resolve", AsBot: in.AsBot}, markdown, now)
				if err != nil {
					return err
				}
				edits = append(edits, edit)
			}
		}
		if err = data.repo.SaveCommentEdits(ctx, id, comments.Version, nil, edits); err != nil {
			return err
		}
		list := []object{}
		for _, c := range comments.Comments {
			if wanted[c.ID] {
				format := "Stored"
				if operation == "resolve" && !wasResolved[c.ID] {
					format = "Resolve"
				}
				list = append(list, commentOutput(c, format))
			}
		}
		result := object{{"comments", list}, {"filePath", comments.FilePath}}
		if comments.PreviousSourceSnapshot != nil {
			result = append(result, field{"previousSourceSnapshot", *comments.PreviousSourceSnapshot})
		}
		if comments.SourceSnapshot != nil {
			result = append(result, field{"sourceSnapshot", *comments.SourceSnapshot})
		}
		return printJSON(out, result)
	}
	if cmd.Parent().Name() == "reply" {
		in.CommentID, _ = cliInteger(c.value("comment"))
		if operation == "add" {
			op = "CreateReply"
		} else {
			in.ReplyID = c.ids[0]
			op = strings.ToUpper(operation[:1]) + operation[1:] + "Reply"
		}
	} else {
		switch operation {
		case "add":
			op = "CreateComment"
			markdown, err = readCLI(ctx, source)
			if err != nil {
				return err
			}
			n, _ := cliInteger(c.value("start-line"))
			in.StartLine = int(n)
			in.EndLine = in.StartLine
			if c.has("end-line") {
				v := c.value("end-line")
				n, _ = cliInteger(v)
				in.EndLine = int(n)
			}
		case "update", "delete":
			in.CommentID = c.ids[0]
			op = strings.ToUpper(operation[:1]) + operation[1:] + "Comment"
		}
	}
	var replySource string
	if op == "CreateReply" {
		replySource, err = readCLI(ctx, source)
		if err != nil {
			return err
		}
	}
	updated, edit, err := model.ChangeComment(op, comments, in, markdown, db.Now())
	if err != nil {
		return commentError(err, in)
	}
	var snapshot *string
	if op == "CreateComment" {
		snapshot = &markdown
	}
	if snapshot != nil && len(comments.Comments) > 0 && (comments.SourceSnapshot == nil || *comments.SourceSnapshot != markdown) {
		err = data.repo.SaveComments(ctx, id, updated)
	} else {
		err = data.repo.SaveCommentEdits(ctx, id, comments.Version, snapshot, []model.CommentEdit{edit})
	}
	if err != nil {
		return err
	}
	if op == "DeleteComment" {
		_, err = fmt.Fprintf(out, "Deleted comment %d.\n", in.CommentID)
		return err
	}
	if op == "DeleteReply" {
		_, err = fmt.Fprintf(out, "Deleted reply %d.\n", in.ReplyID)
		return err
	}
	comment := edit.Comment
	if op != "CreateComment" && !comment.Stale && comments.SourceSnapshot != nil {
		comment.CurrentSourceText = model.RangeText(*comments.SourceSnapshot, comment.StartLine, comment.EndLine)
	}
	if op == "CreateReply" {
		text := comment.CurrentSourceText
		comment = model.ResolveComments(model.Comments{Comments: []model.Comment{comment}}, replySource).Comments[0]
		comment.CurrentSourceText = text
	}
	return printJSON(out, commentOutput(comment, op))
}

func documentError(err error) error {
	if err.Error() == "Document already exists." {
		return fmt.Errorf("A file or folder with this name already exists.")
	}
	return err
}
