package config

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/pelletier/go-toml/v2"
)

type Settings struct {
	Theme                   string   `json:"theme,omitempty" toml:"theme_mode,omitempty"`
	CodeWrap                string   `json:"codeWrap,omitempty" toml:"code_wrap_mode,omitempty"`
	FontScale               float64  `json:"fontScale" toml:"font_scale"`
	ExcludedDirectories     []string `json:"excludedDirectories" toml:"excluded_directories"`
	MaxDepth                int      `json:"maxDepth" toml:"directory_max_depth"`
	MaxFiles                int      `json:"maxFiles" toml:"directory_max_files"`
	MarkdownExtensions      []string `json:"markdownExtensions" toml:"markdown_extensions"`
	ShowHTMLComments        bool     `json:"showHtmlComments" toml:"show_html_comments"`
	ShowHighlightBoundaries bool     `json:"showHighlightBoundaries,omitempty" toml:"show_highlight_boundaries"`
	WideLayout              bool     `json:"wideLayout,omitempty" toml:"wide_layout"`
	WideTables              bool     `json:"wideTables,omitempty" toml:"wide_tables"`
	InlineComments          bool     `json:"inlineComments,omitempty" toml:"inline_comments"`
}

func Defaults() Settings {
	return Settings{FontScale: 1, MaxDepth: 2, MaxFiles: 20, ExcludedDirectories: []string{".git", "node_modules"}, MarkdownExtensions: []string{".md", ".markdown"}, ShowHTMLComments: true}
}

func Path() string {
	if runtime.GOOS == "windows" && os.Getenv("APPDATA") != "" {
		return filepath.Join(os.Getenv("APPDATA"), "sadoku", "config.toml")
	}
	if p := os.Getenv("XDG_CONFIG_HOME"); p != "" {
		return filepath.Join(p, "sadoku", "config.toml")
	}
	p := os.Getenv("HOME")
	if p == "" {
		return ""
	}
	return filepath.Join(p, ".config", "sadoku", "config.toml")
}

func Read() (Settings, map[string]any, error) {
	return readConfig(Path(), false)
}

func readConfig(path string, strict bool) (Settings, map[string]any, error) {
	s := Defaults()
	extra := map[string]any{}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return s, extra, nil
	}
	if err != nil {
		return s, extra, err
	}
	if err := toml.Unmarshal(b, &extra); err != nil {
		if !strict {
			// Other callers historically fall back to defaults on malformed TOML.
			return s, map[string]any{}, nil
		}
		var decodeErr *toml.DecodeError
		if errors.As(err, &decodeErr) {
			line, column := decodeErr.Position()
			return s, nil, fmt.Errorf("%s:%d:%d: %w", path, line, column, err)
		}
		return s, nil, fmt.Errorf("%s: %w", path, err)
	}
	s, err = settingsFromConfig(extra)
	if err != nil && strict {
		return s, extra, fmt.Errorf("%s: %w", path, err)
	}
	return s, extra, err
}

func Validate(s Settings, complete bool) error {
	valid := (s.Theme == "dark" || s.Theme == "light" || (!complete && s.Theme == "")) && (s.CodeWrap == "wrap" || s.CodeWrap == "scroll" || (!complete && s.CodeWrap == "")) && s.FontScale >= 0.75 && s.FontScale <= 1.5 && s.MaxDepth >= 0 && s.MaxFiles > 0 && len(s.MarkdownExtensions) > 0
	seen := map[string]bool{}
	for _, v := range s.ExcludedDirectories {
		if v == "" || v == "." || v == ".." || strings.ContainsAny(v, "/\\") || seen[v] {
			valid = false
		}
		seen[v] = true
	}
	seen = map[string]bool{}
	for _, v := range s.MarkdownExtensions {
		lower := strings.ToLower(v)
		if !strings.HasPrefix(v, ".") || len(v) < 2 || strings.ContainsAny(v[1:], "./\\") || seen[lower] {
			valid = false
		}
		seen[lower] = true
	}
	if !valid {
		return fmt.Errorf("request must contain valid preview settings")
	}
	return nil
}

func Save(s Settings) error {
	if err := Validate(s, true); err != nil {
		return err
	}
	if Path() == "" {
		return fmt.Errorf("Cannot locate the Sadoku config file.")
	}
	_, extra, err := Read()
	if err != nil {
		return err
	}
	// Read tolerates malformed TOML. Preserve the original file on write until
	// the user has repaired it.
	if existing, readErr := os.ReadFile(Path()); readErr == nil {
		if err = toml.Unmarshal(existing, &extra); err != nil {
			return err
		}
	} else if !errors.Is(readErr, os.ErrNotExist) {
		return readErr
	}
	b, err := toml.Marshal(s)
	if err != nil {
		return err
	}
	updates := map[string]any{}
	if err = toml.Unmarshal(b, &updates); err != nil {
		return err
	}
	for k, v := range updates {
		extra[k] = v
	}
	b, err = toml.Marshal(extra)
	if err != nil {
		return err
	}
	return AtomicWrite(Path(), b, 0600)
}

func AtomicWrite(path string, contents []byte, mode os.FileMode) error {
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".sadoku-*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(f.Name()) }()
	if err = f.Chmod(mode); err == nil {
		_, err = f.Write(contents)
	}
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), path)
}

func CommentsDatabasePath() (string, error) {
	dir, err := CommentsDirectory()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "sadoku.sqlite3"), nil
}

func CommentsDirectory() (string, error) {
	if p := os.Getenv("SADOKU_COMMENTS_DIR"); p != "" {
		return p, nil
	}
	if root := os.Getenv(previewRootEnv); root != "" {
		if os.Getenv(previewSourceEnv) == "" {
			return filepath.Join(root, "comments"), nil
		}
		return filepath.Join(os.TempDir(), "sadoku-comments"), nil
	}
	_, extra, err := Read()
	if err != nil {
		return "", err
	}
	if p, ok := extra["commentsDirectory"].(string); ok && p != "" {
		return p, nil
	}
	if p := os.Getenv("MDVIEW_COMMENTS_DIR"); p != "" {
		return p, nil
	}
	home := os.Getenv("HOME")
	if runtime.GOOS == "darwin" && home != "" {
		return filepath.Join(home, "Library", "Application Support", "sadoku", "comments"), nil
	}
	if runtime.GOOS == "windows" && os.Getenv("APPDATA") != "" {
		return filepath.Join(os.Getenv("APPDATA"), "sadoku", "comments"), nil
	}
	if p := os.Getenv("XDG_DATA_HOME"); p != "" {
		return filepath.Join(p, "sadoku", "comments"), nil
	}
	if home == "" {
		cwd, err := os.Getwd()
		if err != nil {
			return "", err
		}
		return filepath.Join(cwd, ".sadoku", "comments"), nil
	}
	return filepath.Join(home, ".local", "share", "sadoku", "comments"), nil
}
