package usecase

import (
	"regexp"
	"strings"
	"unicode"
)

var orderedMarker = regexp.MustCompile(`^([ \t]*)[0-9]{1,9}([.)][ \t]+)`)

// Keep source coordinates, but don't let repeated blank separators divide an
// edit into an unrelated replacement and a deletion.
type commentLine struct {
	number int
	text   string
}

func commentLines(markdown string) []commentLine {
	var lines []commentLine
	fence := ""
	for n, raw := range strings.Split(markdown, "\n") {
		text := strings.TrimSuffix(raw, "\r")
		trimmed := strings.TrimSpace(text)
		if trimmed == "" {
			continue
		}
		if fence != "" {
			if strings.HasPrefix(trimmed, fence) && strings.Trim(trimmed, fence[:1]) == "" {
				fence = ""
			}
		} else if strings.HasPrefix(trimmed, "~~~") || strings.HasPrefix(trimmed, "```") {
			fence = trimmed[:len(trimmed)-len(strings.TrimLeft(trimmed, trimmed[:1]))]
		} else {
			// Renumbering an ordered list preserves item identity.
			text = orderedMarker.ReplaceAllString(text, "${1}1${2}")
		}
		lines = append(lines, commentLine{n + 1, text})
	}
	return lines
}

// Prefer complete, unique runs between blank lines, then individual lines.
// Matching both sides uniquely permits moves without assigning a new line twice.
func uniqueRuns(lines []commentLine, blocks bool) map[string]int {
	positions := make(map[string]int)
	for i := 0; i < len(lines); {
		start := i
		var key strings.Builder
		key.WriteString(lines[i].text)
		i++
		for blocks && i < len(lines) && lines[i].number == lines[i-1].number+1 {
			key.WriteByte('\n')
			key.WriteString(lines[i].text)
			i++
		}
		text := key.String()
		if _, exists := positions[text]; exists {
			start = -1
		}
		positions[text] = start
	}
	return positions
}

func adjacent(lines []commentLine, i int) bool {
	return lines[i+1].number == lines[i].number+1
}

func sectionBody(lines []commentLine, i int) bool {
	return i+1 < len(lines) && strings.HasPrefix(lines[i-1].text, "#") && !strings.HasPrefix(lines[i].text, "#") && strings.HasPrefix(lines[i+1].text, "#")
}

// Each entry is the index of a matching nonblank line, or -1. These are
// indexes into the compact slices, not Markdown source coordinates.
func matchCommentLines(old, next []commentLine) ([]int, []bool) {
	used := make([]bool, len(next))
	pairs := make([]int, len(old))
	for i := range pairs {
		pairs[i] = -1
	}
	pair := func(i, j int) {
		if pairs[i] < 0 && !used[j] {
			pairs[i] = j
			used[j] = true
		}
	}
	for _, blocks := range []bool{true, false} {
		targets := uniqueRuns(next, blocks)
		for key, i := range uniqueRuns(old, blocks) {
			j, ok := targets[key]
			if !ok || i < 0 || j < 0 {
				continue
			}
			for offset := range 1 + strings.Count(key, "\n") {
				pair(i+offset, j+offset)
			}
		}
	}
	// An edit inside one surviving line can disambiguate two neighboring
	// blocks with identical delimiters. Require a unique insertion in both
	// directions so that splitting and merging still use the character diff.
	if len(old) > len(next) {
		matchInsertions(old, next, pairs, used, pair)
	}
	// Bind delimiters within a block first, then cross blank separators.
	// Prefer the following context for headings and the preceding heading
	// for a repeated body between sections.
	for _, withinBlock := range []bool{true, false} {
		for i := len(old) - 2; i >= 0; i-- {
			j := pairs[i+1] - 1
			if j < 0 || old[i].text != next[j].text {
				continue
			}
			if !withinBlock || adjacent(old, i) && adjacent(next, j) {
				pair(i, j)
			}
		}
		for i := 1; i < len(old); i++ {
			j := pairs[i-1] + 1
			if j == 0 || j >= len(next) || old[i].text != next[j].text {
				continue
			}
			if !withinBlock || adjacent(old, i-1) && adjacent(next, j-1) || sectionBody(old, i) || sectionBody(next, j) {
				pair(i, j)
			}
		}
	}
	return pairs, used
}

func mapCommentLines(before, after string) map[int]lineRange {
	old, next := commentLines(before), commentLines(after)
	pairs, used := matchCommentLines(old, next)
	result := make(map[int]lineRange)
	for i, j := range pairs {
		if j < 0 {
			continue
		}
		n := next[j].number
		result[old[i].number] = lineRange{n, n}

		// Preserve blank lines between consecutive matches without anchoring
		// paragraphs to repeated separators.
		if i == 0 || j == 0 || pairs[i-1] != j-1 {
			continue
		}
		width := old[i].number - old[i-1].number
		if width == n-next[j-1].number {
			for k := 1; k < width; k++ {
				result[old[i].number-k] = lineRange{n - k, n - k}
			}
		}
	}
	// Only compare unclaimed lines between anchors in document order. Moved
	// content already has a destination and cannot absorb a neighboring edit.
	start := 0
	for i := 0; i < len(old); {
		if pairs[i] >= 0 {
			start = max(start, pairs[i]+1)
			i++
			continue
		}
		first := i
		var left, right []string
		var numbers []int
		for i < len(old) && pairs[i] < 0 {
			left = append(left, old[i].text)
			i++
		}
		end := len(next)
		if i < len(old) {
			end = pairs[i]
		}
		for j := start; j < end; j++ {
			if !used[j] {
				right = append(right, next[j].text)
				numbers = append(numbers, next[j].number)
			}
		}
		if len(right) == 0 {
			continue
		}
		// An isolated paragraph can be deleted and an unrelated one added
		// in its place. Without any surviving text, the coordinates alone
		// are insufficient evidence to transfer the thread.
		if first > 0 && i < len(old) && start > 0 && end < len(next) &&
			!adjacent(old, first-1) && !adjacent(old, i-1) && !adjacent(next, start-1) && !adjacent(next, end-1) &&
			!sharedContent(left, right) {
			continue
		}
		for line, r := range mapLines(strings.Join(left, "\n"), strings.Join(right, "\n")) {
			result[old[first+line-1].number] = lineRange{numbers[r.start-1], numbers[r.end-1]}
		}
	}
	return result
}

func sharedContent(before, after []string) bool {
	seen := make(map[rune]bool)
	for _, s := range before {
		for _, ch := range s {
			if unicode.IsLetter(ch) || unicode.IsNumber(ch) || unicode.IsSymbol(ch) {
				seen[ch] = true
			}
		}
	}
	for _, s := range after {
		for _, ch := range s {
			if seen[ch] {
				return true
			}
		}
	}
	return false
}

// Recover a deleted or truncated comment only when its entire original text
// has reappeared uniquely. Don't jump to another copy that was already there.
func restoredRange(c Comment, before, after string) (lineRange, bool) {
	if c.SourceText == nil || strings.TrimSpace(*c.SourceText) == "" {
		return lineRange{}, false
	}
	source := "\n" + strings.ReplaceAll(strings.TrimSuffix(*c.SourceText, "\r"), "\r\n", "\n") + "\n"
	index := strings.Index(after, source)
	if index < 0 || strings.LastIndex(after, source) != index || strings.Contains(before, source) {
		return lineRange{}, false
	}
	start := strings.Count(after[:index], "\n") + 1
	return lineRange{start, start + strings.Count(source, "\n") - 2}, true
}

// Limit the search to unpaired lines, with a bounded comparison budget.
func matchInsertions(old, next []commentLine, pairs []int, used []bool, pair func(int, int)) {
	var candidates []int
	for i, row := range old {
		if pairs[i] < 0 && len(row.text) > 1 {
			candidates = append(candidates, i)
		}
	}
	hits := make(map[int]int)
	budget := 1_000_000
	for j, row := range next {
		if used[j] {
			continue
		}
		match := -1
		for _, i := range candidates {
			text := old[i].text
			budget -= len(text)
			if budget < 0 {
				return
			}
			if len(text) >= len(row.text) {
				continue
			}
			k := 0
			for k < len(text) && text[k] == row.text[k] {
				k++
			}
			if !strings.HasSuffix(row.text, text[k:]) {
				continue
			}
			if match >= 0 {
				match = -1
				break
			}
			match = i
		}
		if match >= 0 {
			if _, ok := hits[match]; ok {
				hits[match] = -1
			} else {
				hits[match] = j
			}
		}
	}
	for i, j := range hits {
		if j >= 0 {
			pair(i, j)
		}
	}
}

func rebaseComment(c *Comment, mapping map[int]lineRange, before, after string) {
	if c.Stale && !c.SourceDeleted {
		return
	}
	var span lineRange
	if !c.Stale {
		for line := c.StartLine; line <= c.EndLine; line++ {
			if r, ok := mapping[line]; ok {
				if span.start == 0 || r.start < span.start {
					span.start = r.start
				}
				span.end = max(span.end, r.end)
			}
		}
	}
	if c.SourceDeleted || span.end-span.start < c.OriginalEndLine-c.OriginalStartLine {
		if restored, ok := restoredRange(*c, before, after); ok && (c.SourceDeleted || restored.start <= span.start && span.end <= restored.end) {
			span = restored
		}
	}
	c.Stale = span.start == 0
	c.SourceDeleted = c.Stale
	if !c.Stale {
		c.StartLine, c.EndLine, c.DisplayLine = span.start, span.end, span.start
	}
}
