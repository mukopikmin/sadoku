package model

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"
)

type Author struct {
	Type string `json:"type"`
}

type Reply struct {
	ID              int64  `json:"id"`
	Author          Author `json:"author"`
	Body            string `json:"body"`
	CreatedAt       string `json:"createdAt"`
	UpdatedAt       string `json:"updatedAt"`
	ReviewRequested bool   `json:"reviewRequested,omitempty"`
}

type Comment struct {
	ID                int64   `json:"id"`
	Author            Author  `json:"author"`
	Body              string  `json:"body"`
	StartLine         int     `json:"startLine"`
	EndLine           int     `json:"endLine"`
	OriginalStartLine int     `json:"originalStartLine"`
	OriginalEndLine   int     `json:"originalEndLine"`
	CreatedAt         string  `json:"createdAt"`
	UpdatedAt         string  `json:"updatedAt"`
	Resolved          bool    `json:"resolved"`
	Stale             bool    `json:"stale"`
	ResolvedAt        *string `json:"resolvedAt,omitempty"`
	ResolvedBy        *Author `json:"resolvedBy,omitempty"`
	SourceHash        *string `json:"sourceHash,omitempty"`
	SourceText        *string `json:"sourceText,omitempty"`
	Replies           []Reply `json:"replies"`
	DisplayLine       int     `json:"displayLine,omitempty"`
	CurrentSourceText *string `json:"currentSourceText,omitempty"`
	SourceDeleted     bool    `json:"sourceDeleted,omitempty"`
}

type Comments struct {
	Version                int64     `json:"-"` // Storage version used to reject stale writes.
	FilePath               string    `json:"filePath"`
	Comments               []Comment `json:"comments"`
	SourceSnapshot         *string   `json:"-"`
	PreviousSourceSnapshot *string   `json:"-"`
	GitHubHeadSHA          string    `json:"githubHeadSha,omitempty"`
}

// HashSource matches JavaScript's FNV-1a over UTF-16 code units, including emoji.
func HashSource(text string) string {
	hash := uint32(0x811c9dc5)
	for _, unit := range utf16.Encode([]rune(text)) {
		hash ^= uint32(unit)
		hash *= 0x01000193
	}
	return fmt.Sprintf("%08x", hash)
}
func RangeText(markdown string, start, end int) *string {
	if start < 1 || end < start {
		return nil
	}
	line, offset, first := 1, 0, 0
	for text := range strings.SplitSeq(markdown, "\n") {
		if line == start {
			first = offset
		}
		offset += len(text)
		if line == end {
			quote := markdown[first:offset]
			return &quote
		}
		offset++ // newline
		line++
	}
	return nil
}

type lineRange struct{ start, end int }

const maxLineDiffCells = 1_000_000

// The changed middle uses one-based line numbers relative to the common prefix.
// Equal edges need only offsets, even for very large documents.
type lineDiff struct {
	prefix, oldEnd, newEnd, oldCount int
	middle                           map[int]lineRange
	uncertain                        bool
}

func compareLines(before, after string) lineDiff {
	diff := lineDiff{oldEnd: strings.Count(before, "\n") + 1, newEnd: strings.Count(after, "\n") + 1}
	diff.oldCount = diff.oldEnd
	for diff.prefix < min(diff.oldEnd, diff.newEnd) {
		oldLine, oldRest, _ := strings.Cut(before, "\n")
		newLine, newRest, _ := strings.Cut(after, "\n")
		if oldLine != newLine {
			break
		}
		before, after = oldRest, newRest
		diff.prefix++
	}

	// Preserve the established LCS tie break on repeated lines whenever the
	// full remaining table fits. For larger inputs peel off the common tail.
	fits := func() bool {
		return diff.oldEnd-diff.prefix+1 <= maxLineDiffCells/(diff.newEnd-diff.prefix+1)
	}
	if !fits() {
		for diff.prefix < min(diff.oldEnd, diff.newEnd) {
			oldBreak, newBreak := strings.LastIndexByte(before, '\n'), strings.LastIndexByte(after, '\n')
			if before[oldBreak+1:] != after[newBreak+1:] {
				break
			}
			before, after = before[:max(oldBreak, 0)], after[:max(newBreak, 0)]
			diff.oldEnd--
			diff.newEnd--
		}
	}
	if diff.oldEnd == diff.prefix || diff.newEnd == diff.prefix {
		return diff // Pure insertion or deletion.
	}
	if !fits() {
		diff.uncertain = true
		return diff
	}
	diff.middle = mapLines(strings.Split(before, "\n"), strings.Split(after, "\n"))
	return diff
}

func (d lineDiff) rebase(c *Comment) {
	if c.Stale {
		return
	}
	if d.uncertain && c.StartLine <= d.oldEnd && c.EndLine > d.prefix {
		c.Stale = true
		return
	}
	var mapped lineRange
	include := func(start, end int) {
		if mapped.start == 0 || start < mapped.start {
			mapped.start = start
		}
		mapped.end = max(mapped.end, end)
	}
	if first, last := max(c.StartLine, 1), min(c.EndLine, d.prefix); first <= last {
		include(first, last)
	}
	if d.middle != nil {
		for line := max(c.StartLine, d.prefix+1); line <= min(c.EndLine, d.oldEnd); line++ {
			if r, ok := d.middle[line-d.prefix]; ok {
				include(d.prefix+r.start, d.prefix+r.end)
			}
		}
	}
	last := min(c.EndLine, d.oldCount)
	if last > d.oldEnd && c.StartLine <= last {
		shift := d.newEnd - d.oldEnd
		include(max(c.StartLine, d.oldEnd+1)+shift, last+shift)
	}
	if mapped.start == 0 {
		c.Stale = true
		c.SourceDeleted = true
		return
	}
	c.StartLine, c.EndLine, c.DisplayLine = mapped.start, mapped.end, mapped.start
}

func mapLines(old, new []string) map[int]lineRange {
	width := len(new) + 1
	const maxCells = 16 * 1024 * 1024
	if len(old)+1 > maxCells/width {
		return nil
	}
	lengths := make([]uint32, (len(old)+1)*width)
	for i := len(old) - 1; i >= 0; i-- {
		for j := len(new) - 1; j >= 0; j-- {
			if old[i] == new[j] {
				lengths[i*width+j] = lengths[(i+1)*width+j+1] + 1
			} else {
				lengths[i*width+j] = max(lengths[(i+1)*width+j], lengths[i*width+j+1])
			}
		}
	}
	type match struct{ old, new int }
	matches := []match{}
	i, j := 0, 0
	for i < len(old) && j < len(new) {
		if old[i] == new[j] {
			matches = append(matches, match{i, j})
			i++
			j++
		} else if lengths[(i+1)*width+j] >= lengths[i*width+j+1] {
			i++
		} else {
			j++
		}
	}
	matches = append(matches, match{len(old), len(new)})
	result := map[int]lineRange{}
	prevOld, prevNew := -1, -1
	for _, m := range matches {
		if prevOld+1 <= m.old-1 && prevNew+1 <= m.new-1 {
			changed := mapChangedLines(old[prevOld+1:m.old], new[prevNew+1:m.new])
			for n := prevOld + 1; n < m.old; n++ {
				r, ok := changed[n-prevOld]
				if ok {
					result[n+1] = lineRange{prevNew + 1 + r.start, prevNew + 1 + r.end}
				} else if changed == nil {
					result[n+1] = lineRange{prevNew + 2, m.new}
				}
			}
		}
		if m.old < len(old) {
			result[m.old+1] = lineRange{m.new + 1, m.new + 1}
		}
		prevOld, prevNew = m.old, m.new
	}
	return result
}

// Refine replacement hunks by matching characters, so adjacent edited lines do
// not all inherit the entire hunk. A line can still span multiple new lines
// when a paragraph is rewrapped. Unmatched lines use the replacement between
// their nearest matches; an empty replacement means deletion. Large rewrites
// retain the coarse mapping to bound refinement's memory and CPU cost.
func mapChangedLines(before, after []string) map[int]lineRange {
	if len(before) == 1 && len(after) == 1 {
		return nil
	}
	const maxCharacterDiffWork = 1_000_000
	oldText, newText := strings.Join(before, "\n"), strings.Join(after, "\n")
	newLength := utf8.RuneCountInString(newText)
	if newLength == 0 || utf8.RuneCountInString(oldText) > maxCharacterDiffWork/newLength {
		return nil
	}
	if oldText == "" {
		return nil
	}
	old, new := []rune(oldText), []rune(newText)
	oldLines, newLines := runeLineNumbers(old), runeLineNumbers(new)
	result := map[int]lineRange{}
	type region struct{ oldStart, oldEnd, newStart, newEnd int }
	pending := []region{{0, len(old), 0, len(new)}}
	work := maxCharacterDiffWork
	for len(pending) > 0 {
		r := pending[len(pending)-1]
		pending = pending[:len(pending)-1]
		oldLength, newLength := r.oldEnd-r.oldStart, r.newEnd-r.newStart
		if oldLength == 0 || newLength == 0 {
			continue
		}
		if oldLength > work/newLength {
			return nil
		}
		work -= oldLength * newLength
		// Anchor the longest contiguous surviving text first. Isolated shared
		// letters in a deleted neighbor must not steal the edited line's anchor.
		lengths := make([]int, newLength+1)
		bestOld, bestNew, longest := 0, 0, 0
		for i := r.oldEnd - 1; i >= r.oldStart; i-- {
			for j := r.newStart; j < r.newEnd; j++ {
				length := 0
				if old[i] == new[j] {
					length = lengths[j-r.newStart+1] + 1
				}
				lengths[j-r.newStart] = length
				if length > longest {
					bestOld, bestNew, longest = i, j, length
				}
			}
		}
		if longest == 0 {
			continue
		}
		for n := 0; n < longest; n++ {
			if unicode.IsSpace(old[bestOld+n]) {
				continue
			}
			oldLine, newLine := oldLines[bestOld+n], newLines[bestNew+n]
			mapped, ok := result[oldLine]
			if !ok {
				mapped = lineRange{newLine, newLine}
			} else {
				mapped.start, mapped.end = min(mapped.start, newLine), max(mapped.end, newLine)
			}
			result[oldLine] = mapped
		}
		pending = append(pending,
			region{r.oldStart, bestOld, r.newStart, bestNew},
			region{bestOld + longest, r.oldEnd, bestNew + longest, r.newEnd},
		)
	}
	prevOld, prevNew := 0, 0
	for line := 1; line <= len(before)+1; line++ {
		r, ok := result[line]
		if line == len(before)+1 {
			r.start, ok = len(after)+1, true
		}
		if !ok {
			continue
		}
		if prevNew+1 < r.start {
			for n := prevOld + 1; n < line; n++ {
				result[n] = lineRange{prevNew + 1, r.start - 1}
			}
		}
		prevOld, prevNew = line, r.end
	}
	return result
}

func runeLineNumbers(text []rune) []int {
	lines := make([]int, len(text))
	line := 1
	for i, char := range text {
		lines[i] = line
		if char == '\n' {
			line++
		}
	}
	return lines
}

func ResolveComments(doc Comments, markdown string) Comments {
	var lines []string
	if len(doc.Comments) > 0 {
		lines = strings.Split(markdown, "\n")
	}
	if doc.SourceSnapshot != nil && *doc.SourceSnapshot == markdown {
		for i := range doc.Comments {
			doc.Comments[i].DisplayLine = doc.Comments[i].StartLine
		}
		return currentText(doc, lines)
	}
	var diff lineDiff
	if doc.SourceSnapshot != nil && len(doc.Comments) > 0 {
		diff = compareLines(*doc.SourceSnapshot, markdown)
		if diff.uncertain {
			return resolveLargeCommentDiff(doc, markdown, lines)
		}
	}
	for i := range doc.Comments {
		c := &doc.Comments[i]
		c.DisplayLine = c.StartLine
		if doc.SourceSnapshot != nil {
			diff.rebase(c)
			continue
		}
		if c.SourceText == nil {
			c.SourceText = rangeText(lines, c.StartLine, c.EndLine)
		}
		if c.SourceText == nil {
			empty := ""
			c.SourceText = &empty
		}
		if c.SourceHash == nil {
			hash := HashSource(*c.SourceText)
			c.SourceHash = &hash
		}
		c.OriginalStartLine = c.StartLine
		c.OriginalEndLine = c.EndLine
		count, start := 0, 0
		span := c.EndLine - c.StartLine
		for line := max(1, c.StartLine-40); line <= min(len(lines), c.StartLine+40); line++ {
			text := rangeText(lines, line, line+span)
			if text != nil && *text == *c.SourceText && HashSource(*text) == *c.SourceHash {
				count++
				start = line
			}
		}
		c.Stale = count != 1
		if count == 1 {
			c.StartLine = start
			c.EndLine = start + span
			c.DisplayLine = start
		}
	}
	doc.PreviousSourceSnapshot = doc.SourceSnapshot
	doc.SourceSnapshot = &markdown
	return currentText(doc, lines)
}

// For large diffs, keep anchors whose previous text has exactly one match in
// the new document. Ambiguous or edited anchors become stale.
func resolveLargeCommentDiff(doc Comments, markdown string, lines []string) Comments {
	previous := strings.Split(*doc.SourceSnapshot, "\n")
	source := "\n" + markdown + "\n"
	for i := range doc.Comments {
		c := &doc.Comments[i]
		c.DisplayLine = c.StartLine
		if c.Stale {
			continue
		}
		if c.StartLine < 1 || c.EndLine < c.StartLine || c.EndLine > len(previous) {
			c.Stale = true
			continue
		}
		anchor := "\n" + strings.Join(previous[c.StartLine-1:c.EndLine], "\n") + "\n"
		match := strings.Index(source, anchor)
		if match < 0 || strings.Contains(source[match+1:], anchor) {
			c.Stale = true
			continue
		}
		start := strings.Count(source[:match], "\n") + 1
		c.EndLine = start + c.EndLine - c.StartLine
		c.StartLine, c.DisplayLine = start, start
	}
	doc.PreviousSourceSnapshot = doc.SourceSnapshot
	doc.SourceSnapshot = &markdown
	return currentText(doc, lines)
}

func rangeText(lines []string, start, end int) *string {
	if start < 1 || end < start || end > len(lines) {
		return nil
	}
	text := strings.Join(lines[start-1:end], "\n")
	return &text
}

func currentText(doc Comments, lines []string) Comments {
	for i := range doc.Comments {
		c := &doc.Comments[i]
		c.CurrentSourceText = nil
		if !c.Stale {
			c.CurrentSourceText = rangeText(lines, c.StartLine, c.EndLine)
		}
	}
	return doc
}

type CommentInput struct {
	CommentID, ReplyID             int64
	StartLine, EndLine             int
	Body                           string
	Resolved, AsBot, RequestReview bool
}

// CommentEdit carries the affected rows from a validated domain operation.
type CommentEdit struct {
	Operation string
	Comment   Comment
	Reply     Reply
}

func ChangeComment(operation string, doc Comments, in CommentInput, markdown, now string) (Comments, CommentEdit, error) {
	body := TrimSpace(in.Body)
	author := Author{Type: "human"}
	if in.AsBot {
		author.Type = "bot"
	}
	if operation == "CreateComment" {
		if body == "" {
			return doc, CommentEdit{}, &RuleError{InvalidInput, "Comment body is required."}
		}
		text := RangeText(markdown, in.StartLine, in.EndLine)
		if text == nil {
			return doc, CommentEdit{}, ErrCommentRange
		}
		if len(doc.Comments) > 0 && (doc.SourceSnapshot == nil || *doc.SourceSnapshot != markdown) {
			doc = ResolveComments(doc, markdown)
		}
		id := int64(1)
		for _, c := range doc.Comments {
			id = max(id, c.ID+1)
		}
		hash := HashSource(*text)
		c := Comment{ID: id, Author: author, Body: body, StartLine: in.StartLine, EndLine: in.EndLine, OriginalStartLine: in.StartLine, OriginalEndLine: in.EndLine, CreatedAt: now, UpdatedAt: now, SourceText: text, SourceHash: &hash, CurrentSourceText: text, Replies: []Reply{}}
		doc.Comments = append(doc.Comments, c)
		doc.SourceSnapshot = &markdown
		return doc, CommentEdit{Operation: operation, Comment: c}, nil
	}
	index := -1
	for i, c := range doc.Comments {
		if c.ID == in.CommentID {
			index = i
			break
		}
	}
	if index < 0 {
		return doc, CommentEdit{}, &RuleError{MissingItem, "Comment not found."}
	}
	c := doc.Comments[index]
	edit := CommentEdit{Operation: operation}
	switch operation {
	case "DeleteComment":
		doc.Comments = append(doc.Comments[:index], doc.Comments[index+1:]...)
		return doc, CommentEdit{Operation: operation, Comment: c}, nil
	case "UpdateComment":
		if body == "" {
			return doc, CommentEdit{}, &RuleError{InvalidInput, "Comment body is required."}
		}
		c.Body = body
	case "SetCommentResolution":
		c.Resolved = in.Resolved
		c.ResolvedAt = nil
		c.ResolvedBy = nil
		if in.Resolved {
			c.ResolvedAt = &now
			c.ResolvedBy = &author
		}
	case "CreateReply":
		if body == "" {
			return doc, CommentEdit{}, &RuleError{InvalidInput, "Reply body is required."}
		}
		if in.RequestReview && c.Resolved {
			return doc, CommentEdit{}, &RuleError{InvalidInput, "Cannot request review on a resolved comment."}
		}
		if in.RequestReview && !in.AsBot {
			return doc, CommentEdit{}, &RuleError{InvalidInput, "Review requests require a bot author."}
		}
		id := int64(1)
		for _, r := range c.Replies {
			id = max(id, r.ID+1)
		}
		edit.Reply = Reply{ID: id, Author: author, Body: body, CreatedAt: now, UpdatedAt: now, ReviewRequested: in.RequestReview}
		c.Replies = append(c.Replies, edit.Reply)
	case "UpdateReply", "DeleteReply":
		i := -1
		for n, r := range c.Replies {
			if r.ID == in.ReplyID {
				i = n
				break
			}
		}
		if i < 0 {
			return doc, CommentEdit{}, &RuleError{MissingItem, "Reply not found."}
		}
		if operation == "DeleteReply" {
			edit.Reply = c.Replies[i]
			c.Replies = append(c.Replies[:i], c.Replies[i+1:]...)
		} else {
			if body == "" {
				return doc, CommentEdit{}, &RuleError{InvalidInput, "Reply body is required."}
			}
			c.Replies[i].Body = body
			c.Replies[i].UpdatedAt = now
			edit.Reply = c.Replies[i]
		}
	default:
		return doc, CommentEdit{}, &RuleError{UnknownOperation, "Unknown comment operation."}
	}
	c.UpdatedAt = now
	doc.Comments[index] = c
	edit.Comment = c
	return doc, edit, nil
}
