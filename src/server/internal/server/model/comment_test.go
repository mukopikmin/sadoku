package model

import (
	"fmt"
	"strings"
	"testing"
)

func TestCommentWorkflow(t *testing.T) {
	doc := Comments{Comments: []Comment{}}
	updated, result, err := ChangeComment("CreateComment", doc, CommentInput{StartLine: 2, EndLine: 3, Body: " review "}, "# Title\nfirst\nsecond", "2026-10-25T00:00:00.000Z")
	if err != nil {
		t.Fatal(err)
	}
	c := result.Comment
	if c.Body != "review" || c.ID != 1 || *c.SourceText != "first\nsecond" {
		t.Fatalf("comment: %+v", c)
	}
	updated, result, err = ChangeComment("CreateReply", updated, CommentInput{CommentID: 1, Body: "bot", AsBot: true, RequestReview: true}, "", "2026-10-25T00:00:01.000Z")
	if err != nil {
		t.Fatal(err)
	}
	if !result.Comment.Replies[0].ReviewRequested {
		t.Fatal("missing review request")
	}
	_, _, err = ChangeComment("CreateReply", updated, CommentInput{CommentID: 1, Body: "human", RequestReview: true}, "", "")
	if err == nil {
		t.Fatal("accepted human review request")
	}
	resolved, _, err := ChangeComment("SetCommentResolution", updated, CommentInput{CommentID: 1, Resolved: true, AsBot: true}, "", "2026-10-25T00:00:02.000Z")
	if err != nil {
		t.Fatal(err)
	}
	if resolved.Comments[0].ResolvedBy.Type != "bot" {
		t.Fatal("missing resolver")
	}
}

func TestRebaseLargeDocumentKeepsDistantMovedRanges(t *testing.T) {
	lines := make([]string, 4000)
	for i := range lines {
		lines[i] = fmt.Sprintf("original line %d", i)
	}
	before := strings.Join(lines, "\n")
	prefix := make([]string, 100)
	for i := range prefix {
		prefix[i] = fmt.Sprintf("inserted line %d", i)
	}
	after := strings.Join(append(prefix, lines...), "\n")
	comments, _, err := ChangeComment("CreateComment", Comments{Comments: []Comment{}}, CommentInput{StartLine: 2000, EndLine: 2001, Body: "Review"}, before, "2026-10-26T00:00:00.000Z")
	if err != nil {
		t.Fatal(err)
	}
	rebased := ResolveComments(comments, after).Comments[0]
	if rebased.Stale || rebased.StartLine != 2100 || rebased.EndLine != 2101 || rebased.OriginalStartLine != 2000 || rebased.OriginalEndLine != 2001 {
		t.Fatalf("large document range was lost: %+v", rebased)
	}
}
func TestLargeRewritePreservesUncertainComments(t *testing.T) {
	before := "header\n" + strings.Repeat("old\n", 1100) + "footer"
	after := "header\n" + strings.Repeat("replacement\n", 1200) + "footer"
	doc := Comments{}
	for _, span := range []lineRange{{1, 1}, {2, 2}, {1102, 1102}, {1, 2}} {
		var err error
		doc, _, err = ChangeComment("CreateComment", doc, CommentInput{StartLine: span.start, EndLine: span.end, Body: "Review"}, before, "created")
		if err != nil {
			t.Fatal(err)
		}
	}
	doc = ResolveComments(doc, after)
	for i, line := range map[int]int{0: 1, 2: 1202} {
		c := doc.Comments[i]
		if c.Stale || c.StartLine != line || c.EndLine != line || c.CurrentSourceText == nil || *c.CurrentSourceText != *c.SourceText {
			t.Fatalf("unchanged edge failed to follow rewrite: %+v", c)
		}
	}
	for _, i := range []int{1, 3} {
		c := doc.Comments[i]
		quote := *RangeText(before, c.OriginalStartLine, c.OriginalEndLine)
		if !c.Stale || c.SourceDeleted || c.CurrentSourceText != nil || c.SourceText == nil || *c.SourceText != quote || c.Body != "Review" {
			t.Fatalf("uncertain comment lost its source: %+v", c)
		}
	}
}

func TestResolveEmptyReviewAdvancesSnapshot(t *testing.T) {
	before, after := "old", "new"
	doc := ResolveComments(Comments{SourceSnapshot: &before}, after)
	if doc.PreviousSourceSnapshot != &before || doc.SourceSnapshot == nil || *doc.SourceSnapshot != after || len(doc.Comments) != 0 {
		t.Fatalf("unexpected snapshot transition: %+v", doc)
	}
}

func TestRebaseRepeatedTrailingLineKeepsFirstMatch(t *testing.T) {
	before := "old\nanchor"
	doc := Comments{SourceSnapshot: &before, Comments: []Comment{{StartLine: 2, EndLine: 2}}}
	c := ResolveComments(doc, "anchor\nanchor").Comments[0]
	if c.Stale || c.StartLine != 1 || c.EndLine != 1 {
		t.Fatalf("repeated line matched the wrong occurrence: %+v", c)
	}
}

func TestRebaseComments(t *testing.T) {
	before := "# Title\nfirst\nsecond\nremoved\nend"
	after := "# Title\ninserted\nfirst edited\nsecond\nend"
	doc := Comments{SourceSnapshot: &before, Comments: []Comment{{ID: 1, StartLine: 2, EndLine: 3}, {ID: 2, StartLine: 4, EndLine: 4}}}
	doc = ResolveComments(doc, after)
	if c := doc.Comments[0]; c.StartLine != 3 || c.EndLine != 4 || c.Stale || c.CurrentSourceText == nil {
		t.Fatalf("rebased: %+v", c)
	}
	if c := doc.Comments[1]; !c.Stale || !c.SourceDeleted || c.CurrentSourceText != nil {
		t.Fatalf("deleted: %+v", c)
	}
}

func TestRebaseCommentsKeepsEditedRangesSeparate(t *testing.T) {
	for _, test := range []struct {
		name, before, after string
		start, end          int
		wantStart, wantEnd  int
	}{
		{"adjacent edits", "# Title\nTarget paragraph\nNeighbor paragraph\nend", "# Title\nTarget paragraph edited\nNeighbor paragraph edited\nend", 2, 2, 2, 2},
		{"adjacent replacements", "# Title\nTarget old\nNeighbor old\nend", "# Title\nTarget new\nNeighbor new\nend", 2, 2, 2, 2},
		{"edited list items", "# Title\n- First item\n- Second item\nend", "# Title\n- First changed\n- Second changed\nend", 3, 3, 3, 3},
		{"insert before edited target", "# Title\nTarget paragraph\nend", "# Title\nNew introduction\nTarget paragraph edited\nend", 2, 2, 3, 3},
		{"insert after edited target", "# Title\nTarget paragraph\nend", "# Title\nTarget paragraph edited\nNew conclusion\nend", 2, 2, 2, 2},
		{"split target", "# Title\nTarget paragraph continues here\nNeighbor paragraph\nend", "# Title\nTarget paragraph\ncontinues here\nNeighbor paragraph edited\nend", 2, 2, 2, 3},
		{"merge target", "# Title\nTarget paragraph\ncontinues here\nNeighbor paragraph\nend", "# Title\nTarget paragraph continues here\nNeighbor paragraph edited\nend", 2, 3, 2, 2},
		{"Japanese and emoji", "# 見出し\n対象の文章です🐱\n隣の文章です🐶\n終わり", "# 見出し\n導入を追加\n対象の文章を修正しました🐱\n隣の文章を修正しました🐶\n終わり", 2, 2, 3, 3},
		{"unchanged target after nearby deletion", "# Title\nremove me\nTarget paragraph\nend", "# Title\nTarget paragraph\nend", 3, 3, 2, 2},
		{"full replacement", "# Title\nabc\nend", "# Title\nXYZ\nUVW\nend", 2, 2, 2, 3},
		{"full replacement beside edited text", "# Title\nabc\nTarget paragraph\nend", "# Title\nXYZ\nTarget paragraph edited\nend", 2, 2, 2, 2},
		{"large replacement", "# Title\n" + strings.Repeat("a", 1000) + "\nend", "# Title\n" + strings.Repeat("b", 1000) + "\n" + strings.Repeat("c", 1000) + "\nend", 2, 2, 2, 3},
	} {
		t.Run(test.name, func(t *testing.T) {
			doc, _, err := ChangeComment("CreateComment", Comments{}, CommentInput{StartLine: test.start, EndLine: test.end, Body: "Review"}, test.before, "created")
			if err != nil {
				t.Fatal(err)
			}
			original := *doc.Comments[0].SourceText
			for _, markdown := range []string{test.after, "prefix\n" + test.after} {
				doc = ResolveComments(doc, markdown)
				c := doc.Comments[0]
				shift := 0
				if strings.HasPrefix(markdown, "prefix\n") {
					shift = 1
				}
				if c.Stale || c.SourceDeleted || c.StartLine != test.wantStart+shift || c.EndLine != test.wantEnd+shift || c.DisplayLine != c.StartLine {
					t.Fatalf("comment attached to surrounding text: %+v", c)
				}
				if c.CurrentSourceText == nil || *c.CurrentSourceText != *RangeText(markdown, test.wantStart+shift, test.wantEnd+shift) {
					t.Fatalf("incorrect current source: %+v", c)
				}
				if *c.SourceText != original || c.OriginalStartLine != test.start || c.OriginalEndLine != test.end {
					t.Fatalf("original source changed: %+v", c)
				}
			}
		})
	}
}

func TestRebaseDeletedCommentBesideEditedText(t *testing.T) {
	before := "# Title\nDELETE\nTarget paragraph\nend"
	doc, _, err := ChangeComment("CreateComment", Comments{}, CommentInput{StartLine: 2, EndLine: 2, Body: "Review removed text"}, before, "created")
	if err != nil {
		t.Fatal(err)
	}
	doc, _, err = ChangeComment("CreateComment", doc, CommentInput{StartLine: 3, EndLine: 3, Body: "Review remaining text"}, before, "created")
	if err != nil {
		t.Fatal(err)
	}
	doc = ResolveComments(doc, "# Title\nTarget paragraph edited\nend")
	if c := doc.Comments[0]; !c.Stale || !c.SourceDeleted || c.CurrentSourceText != nil {
		t.Fatalf("deleted comment attached to edited neighbor: %+v", c)
	}
	if c := doc.Comments[1]; c.Stale || c.StartLine != 2 || c.EndLine != 2 || c.CurrentSourceText == nil || *c.CurrentSourceText != "Target paragraph edited" {
		t.Fatalf("remaining comment did not follow edited text: %+v", c)
	}
}

func TestSourceRangesAndStableHashes(t *testing.T) {
	for _, test := range []struct {
		start, end int
		expected   *string
	}{
		{1, 2, stringPointer("first\nsecond")}, {2, 3, stringPointer("second\nthird")},
		{0, 1, nil}, {2, 1, nil}, {1, 4, nil},
	} {
		actual := RangeText("first\nsecond\nthird", test.start, test.end)
		if (actual == nil) != (test.expected == nil) || actual != nil && *actual != *test.expected {
			t.Errorf("range %d-%d: %v", test.start, test.end, actual)
		}
	}
	for text, expected := range map[string]string{"Body": "428a1095", "": "811c9dc5"} {
		if actual := HashSource(text); actual != expected {
			t.Errorf("hash %q: %s", text, actual)
		}
	}
}

func stringPointer(value string) *string { return &value }

func TestLegacyCommentSearchBoundaries(t *testing.T) {
	for _, test := range []struct {
		name, markdown, source    string
		start, end, expectedStart int
		stale                     bool
	}{
		{"unchanged", "# Title\n\nBody\n", "Body", 3, 3, 3, false},
		{"single-line moved", "# Title\n\ninserted\nBody\n", "Body", 3, 3, 4, false},
		{"single-line ambiguous", "Body\nBody\n", "Body", 3, 3, 3, true},
		{"multi-line moved", "intro\nalpha\nbeta\noutro", "alpha\nbeta", 1, 2, 2, false},
		{"ambiguous range", "alpha\nbeta\nchanged\nalpha\nbeta", "alpha\nbeta", 1, 2, 1, true},
		{"deleted", "# Title\n\nremoved\n", "Body", 3, 3, 3, true},
	} {
		t.Run(test.name, func(t *testing.T) {
			hash := HashSource(test.source)
			comment := Comment{StartLine: test.start, EndLine: test.end, SourceText: &test.source, SourceHash: &hash}
			actual := ResolveComments(Comments{Comments: []Comment{comment}}, test.markdown).Comments[0]
			if actual.StartLine != test.expectedStart || actual.Stale != test.stale || actual.OriginalStartLine != test.start || actual.OriginalEndLine != test.end {
				t.Fatalf("resolved position: %+v", actual)
			}
		})
	}
	for _, count := range []int{40, 41} {
		t.Run(fmt.Sprintf("search radius %d", count), func(t *testing.T) {
			before := []string{}
			for n := 0; n < count; n++ {
				before = append(before, fmt.Sprintf("before %d", n))
			}
			markdown := strings.Join(append(before, "Body"), "\n")
			text, hash := "Body", HashSource("Body")
			actual := ResolveComments(Comments{Comments: []Comment{{StartLine: 1, EndLine: 1, SourceText: &text, SourceHash: &hash}}}, markdown).Comments[0]
			if actual.Stale != (count == 41) {
				t.Fatalf("search radius changed: %+v", actual)
			}
			if count == 40 && actual.StartLine != 41 {
				t.Fatalf("did not follow line: %+v", actual)
			}
		})
	}
}

func TestCommentValidationAndReplyLifecycle(t *testing.T) {
	for _, test := range []CommentInput{{StartLine: 0, EndLine: 1, Body: "x"}, {StartLine: 2, EndLine: 1, Body: "x"}, {StartLine: 1, EndLine: 3, Body: "x"}, {StartLine: 1, EndLine: 1, Body: " \n"}} {
		if _, _, err := ChangeComment("CreateComment", Comments{}, test, "one\ntwo", "now"); err == nil {
			t.Fatalf("accepted invalid comment: %+v", test)
		}
	}
	doc, _, err := ChangeComment("CreateComment", Comments{}, CommentInput{StartLine: 1, EndLine: 1, Body: "comment"}, "source", "created")
	if err != nil {
		t.Fatal(err)
	}
	doc, _, err = ChangeComment("CreateReply", doc, CommentInput{CommentID: 1, Body: "reply", AsBot: true, RequestReview: true}, "source", "reply-created")
	if err != nil {
		t.Fatal(err)
	}
	doc, result, err := ChangeComment("UpdateReply", doc, CommentInput{CommentID: 1, ReplyID: 1, Body: " updated "}, "source", "reply-updated")
	if err != nil {
		t.Fatal(err)
	}
	reply := result.Comment.Replies[0]
	if reply.Body != "updated" || reply.CreatedAt != "reply-created" || reply.UpdatedAt != "reply-updated" || !reply.ReviewRequested {
		t.Fatalf("reply metadata changed: %+v", reply)
	}
	doc, _, err = ChangeComment("SetCommentResolution", doc, CommentInput{CommentID: 1, Resolved: true}, "source", "resolved")
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err = ChangeComment("CreateReply", doc, CommentInput{CommentID: 1, Body: "review", AsBot: true, RequestReview: true}, "source", "later"); err == nil {
		t.Fatal("requested review on a resolved comment")
	}
	doc, _, err = ChangeComment("SetCommentResolution", doc, CommentInput{CommentID: 1, Resolved: false}, "source", "reopened")
	if err != nil {
		t.Fatal(err)
	}
	if doc.Comments[0].ResolvedAt != nil || doc.Comments[0].ResolvedBy != nil {
		t.Fatal("reopened comment retained resolution metadata")
	}
	doc, _, err = ChangeComment("DeleteReply", doc, CommentInput{CommentID: 1, ReplyID: 1}, "source", "deleted")
	if err != nil || len(doc.Comments[0].Replies) != 0 {
		t.Fatal("reply not removed", err)
	}
	if _, _, err = ChangeComment("DeleteComment", doc, CommentInput{CommentID: 99}, "source", "now"); err == nil {
		t.Fatal("deleted unknown comment")
	}
}

func TestRebaseMarkdownBlocks(t *testing.T) {
	const code = "~~~js\nconst a = 1\nreturn a\n~~~"
	const other = "~~~js\nconst a = 1\nreturn 0\n~~~"
	const tables = "| Name |\n| --- |\n| A |\n\n| Name |\n| --- |\n| B |"
	const repeated = "# Doc\n\n## Notes\n\nA\n\n## Notes\n\nB"
	const numbered = "1. Item A\n2. Item B\n3. Item C"
	long := strings.Repeat("x", 520)
	for _, tc := range []struct {
		name, before, after            string
		start, end, wantStart, wantEnd int
	}{
		{"unrelated paragraph", "Title\n\nりんご\n\nEnd", "Title\n\n東京\n\nEnd", 3, 3, 0, 0},
		{"blank within intact gap", "First\n\nSecond", "Title\nFirst\n\nSecond", 2, 2, 3, 3},
		{"shared fences", other + "\n\n" + code + "\n\nTail", code + "\n\nTail", 6, 9, 1, 4},
		{"insert similar block", code, other + "\n\n" + code, 1, 4, 6, 9},
		{"edit and remove", other + "\n\n" + code, strings.Replace(code, "return a", "return a + 1", 1), 6, 9, 1, 4},
		{"repeated heading", repeated, "# Doc\n\n## Notes\n\nB", 7, 7, 3, 3},
		{"removed heading", repeated, "# Doc\n\n## Notes\n\nB", 3, 3, 0, 0},
		{"table header", tables, "| Name |\n| --- |\n| B |", 5, 5, 1, 1},
		{"move", "A\n\nB\n\nC", "C\n\nB\n\nA", 1, 1, 5, 5},
		{"numbered insert", numbered, "1. Item X\n2. Item A\n3. Item B\n4. Item C", 2, 2, 3, 3},
		{"numbered deletion", numbered, "1. Item B\n2. Item C", 1, 1, 0, 0},
		{"fenced numbers", "~~~\n1. item\n2. item\n~~~", "~~~\n2. item\n~~~", 3, 3, 2, 2},
		{"line endings", long + "\n\n" + long + "B\n", long + "\r\n\r\n" + long + "B\r\n", 3, 3, 3, 3},
		{"large adjacent edits", long + "A\n" + long + "B", long + "A!\n" + long + "B!", 2, 2, 2, 2},
		{"split paragraph", "東京から大阪まで\n\n終端", "東京から\n\n大阪まで\n\n終端", 1, 1, 1, 3},
		{"insert beside edit", "対象\n\n末尾", "追加説明\n\n対象を編集\n\n末尾", 1, 1, 3, 3},
	} {
		t.Run(tc.name, func(t *testing.T) {
			doc, _, err := ChangeComment("CreateComment", Comments{}, CommentInput{StartLine: tc.start, EndLine: tc.end, Body: "Review"}, tc.before, "created")
			if err != nil {
				t.Fatal(err)
			}
			c := ResolveComments(doc, tc.after).Comments[0]
			if tc.wantStart == 0 {
				if !c.SourceDeleted || !c.Stale || c.CurrentSourceText != nil {
					t.Fatalf("removed target still attached: %+v", c)
				}
				return
			}
			if c.Stale || c.SourceDeleted || c.StartLine != tc.wantStart || c.EndLine != tc.wantEnd || c.CurrentSourceText == nil || *c.CurrentSourceText != *RangeText(tc.after, tc.wantStart, tc.wantEnd) {
				t.Fatalf("wrong target: %+v", c)
			}
		})
	}
}

func TestRebaseRestoreRequiresUniqueOriginal(t *testing.T) {
	const source = "Title\n\nFirst\n\nSecond"
	for _, intermediate := range []string{"", "Title", "Title\n\nSecond"} {
		doc, _, err := ChangeComment("CreateComment", Comments{}, CommentInput{StartLine: 3, EndLine: 5, Body: "Review"}, source, "created")
		if err != nil {
			t.Fatal(err)
		}
		doc = ResolveComments(doc, intermediate)
		c := ResolveComments(doc, source).Comments[0]
		if c.Stale || c.SourceDeleted || c.StartLine != 3 || c.EndLine != 5 || c.DisplayLine != 3 || *c.CurrentSourceText != *c.SourceText {
			t.Fatalf("restore: %+v", c)
		}
	}
	doc, _, err := ChangeComment("CreateComment", Comments{}, CommentInput{StartLine: 3, EndLine: 3, Body: "Review"}, source, "created")
	if err != nil {
		t.Fatal(err)
	}
	doc = ResolveComments(doc, "Title")
	if c := ResolveComments(doc, "Title\nFirst\nFirst").Comments[0]; !c.Stale || !c.SourceDeleted {
		t.Fatalf("ambiguous restore: %+v", c)
	}
}

func TestLargeCommentDiffKeepsOnlyUnambiguousAnchors(t *testing.T) {
	lines := make([]string, 20000)
	for i := range lines {
		lines[i] = fmt.Sprintf("line %d", i+1)
	}
	before := strings.Join(lines, "\n")
	after := "Inserted\n" + before + "\n" + lines[9]
	comments := Comments{
		SourceSnapshot: &before,
		Comments: []Comment{
			{StartLine: 20000, EndLine: 20000, OriginalStartLine: 19999},
			{StartLine: 10, EndLine: 10, OriginalStartLine: 10},
		},
	}
	got := ResolveComments(comments, after).Comments
	if got[0].Stale || got[0].StartLine != 20001 || got[0].OriginalStartLine != 19999 {
		t.Fatalf("unique anchor was lost: %+v", got[0])
	}
	if !got[1].Stale || got[1].StartLine != 10 {
		t.Fatalf("ambiguous anchor was moved: %+v", got[1])
	}
}
