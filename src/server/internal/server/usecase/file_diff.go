package usecase

import (
	"regexp"
	"strconv"
	"strings"
)

type FileDiff struct {
	Path  string
	lines []string
}

var diffHunkHeader = regexp.MustCompile(`^@@ -([0-9]+)(?:,([0-9]+))? \+([0-9]+)(?:,([0-9]+))? @@(?: .*)?$`)

func ParseFileDiff(source string) (FileDiff, error) {
	if strings.ContainsRune(source, 0) {
		return FileDiff{}, invalidFileDiff()
	}
	lines := strings.Split(strings.TrimSuffix(strings.ReplaceAll(source, "\r\n", "\n"), "\n"), "\n")
	if strings.HasPrefix(lines[0], "diff --git ") {
		lines = lines[1:]
		if len(lines) > 0 && strings.HasPrefix(lines[0], "index ") {
			lines = lines[1:]
		}
	}
	if len(lines) < 4 {
		return FileDiff{}, invalidFileDiff()
	}
	oldPath := diffHeaderPath(lines[0], "--- ")
	newPath := diffHeaderPath(lines[1], "+++ ")
	if strings.HasPrefix(oldPath, "a/") && strings.HasPrefix(newPath, "b/") {
		oldPath, newPath = oldPath[2:], newPath[2:]
	}
	if oldPath == "" || oldPath == "/dev/null" || oldPath != newPath {
		return FileDiff{}, invalidFileDiff()
	}
	return FileDiff{Path: oldPath, lines: lines[2:]}, nil
}

func diffHeaderPath(line, prefix string) string {
	value, ok := strings.CutPrefix(line, prefix)
	if !ok {
		return ""
	}
	value, _, _ = strings.Cut(value, "\t")
	if strings.HasPrefix(value, `"`) {
		decoded, _ := strconv.Unquote(value)
		return decoded
	}
	return value
}

func diffRange(start, count string) (offset, size int, ok bool) {
	offset, err := strconv.Atoi(start)
	if err != nil {
		return 0, 0, false
	}
	size = 1
	if count != "" {
		size, err = strconv.Atoi(count)
	}
	if err != nil || (size > 0 && offset == 0) {
		return 0, 0, false
	}
	if size > 0 {
		offset--
	}
	return offset, size, true
}

func (diff FileDiff) Apply(original string) (string, error) {
	source := strings.SplitAfter(original, "\n")
	if source[len(source)-1] == "" {
		source = source[:len(source)-1]
	}
	eol := "\n"
	if firstEnd := strings.IndexByte(original, '\n'); firstEnd > 0 && original[firstEnd-1] == '\r' {
		eol = "\r\n"
	}
	var result []string
	consumed := 0
	lines := diff.lines
	for len(lines) > 0 {
		header := diffHunkHeader.FindStringSubmatch(lines[0])
		if header == nil {
			return "", invalidFileDiff()
		}
		lines = lines[1:]
		oldOffset, oldCount, oldOK := diffRange(header[1], header[2])
		newOffset, newCount, newOK := diffRange(header[3], header[4])
		if !oldOK || !newOK || oldOffset < consumed || newOffset-len(result) != oldOffset-consumed {
			return "", invalidFileDiff()
		}
		if oldOffset > len(source) || oldCount > len(source)-oldOffset {
			return "", diffConflict()
		}
		result = append(result, source[consumed:oldOffset]...)
		consumed = oldOffset
		for oldCount > 0 || newCount > 0 {
			if len(lines) == 0 || len(lines[0]) == 0 || !strings.ContainsRune(" +-", rune(lines[0][0])) {
				return "", invalidFileDiff()
			}
			kind, content := lines[0][0], lines[0][1:]
			lines = lines[1:]
			ending := eol
			if len(lines) > 0 && lines[0] == `\ No newline at end of file` {
				ending = ""
				lines = lines[1:]
			}
			if kind != '+' {
				if oldCount == 0 {
					return "", invalidFileDiff()
				}
				actual := source[consumed]
				if ending != "" && strings.HasSuffix(actual, "\r\n") {
					ending = "\r\n"
				} else if ending != "" {
					ending = "\n"
				}
				if actual != content+ending {
					return "", diffConflict()
				}
				consumed++
				oldCount--
			}
			if kind != '-' {
				if newCount == 0 {
					return "", invalidFileDiff()
				}
				result = append(result, content+ending)
				newCount--
			}
		}
	}
	result = append(result, source[consumed:]...)
	for _, line := range result[:max(0, len(result)-1)] {
		if !strings.HasSuffix(line, "\n") {
			return "", invalidFileDiff()
		}
	}
	updated := strings.Join(result, "")
	if updated == original {
		return "", Fail("failed_precondition", "The patch does not change the file.")
	}
	return updated, nil
}

func invalidFileDiff() error {
	return Fail("invalid_argument", "Use a unified diff that modifies one existing file.")
}

func diffConflict() error {
	return Fail("aborted", "The patch does not match the file at the specified lines. Check the current file and try again.")
}
