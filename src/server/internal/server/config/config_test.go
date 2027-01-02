package config

import (
	"math"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestHighlightBoundaryConfiguration(t *testing.T) {
	for _, test := range []struct {
		name, contents   string
		enabled, invalid bool
	}{
		{name: "default"},
		{name: "enabled", contents: "show_highlight_boundaries = true", enabled: true},
		{name: "disabled", contents: "show_highlight_boundaries = false"},
		{name: "string", contents: "show_highlight_boundaries = 'false'", invalid: true},
		{name: "number", contents: "show_highlight_boundaries = 1", invalid: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Setenv("XDG_CONFIG_HOME", t.TempDir())
			t.Setenv("APPDATA", "")
			if err := AtomicWrite(Path(), []byte(test.contents), 0600); err != nil {
				t.Fatal(err)
			}
			settings, _, err := Read()
			if test.invalid {
				if err == nil || err.Error() != "show_highlight_boundaries in Sadoku config must be a boolean." {
					t.Fatalf("invalid highlight boundaries: %v", err)
				}
			} else if err != nil || settings.ShowHighlightBoundaries != test.enabled {
				t.Fatalf("highlight boundaries: %+v %v", settings, err)
			}
		})
	}
}

func TestSettingsPreserveExistingConfiguration(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	t.Setenv("APPDATA", "")
	t.Setenv("SADOKU_COMMENTS_DIR", "")
	t.Setenv("MDVIEW_COMMENTS_DIR", "")
	if err := AtomicWrite(Path(), []byte(`commentsDirectory = '/old/comments'
custom = 'keep'
show_html_comments = false

[start]
port = 4000
no_open = true
`), 0600); err != nil {
		t.Fatal(err)
	}
	s, _, err := Read()
	if err != nil || s.ShowHTMLComments || s.MaxDepth != 2 {
		t.Fatalf("read %+v %v", s, err)
	}
	s.Theme = "dark"
	s.CodeWrap = "wrap"
	s.ExcludedDirectories = []string{}
	if err = Save(s); err != nil {
		t.Fatal(err)
	}
	s, extra, err := Read()
	if err != nil || extra["custom"] != "keep" || extra["commentsDirectory"] != "/old/comments" || s.ShowHTMLComments || len(s.ExcludedDirectories) != 0 {
		t.Fatalf("save %+v %+v %v", s, extra, err)
	}
	_, start, err := ReadForStart()
	if err != nil || start.Port != 4000 || !start.NoOpen {
		t.Fatalf("saved start defaults: %+v, %v", start, err)
	}
	directory, err := CommentsDirectory()
	if err != nil || directory != "/old/comments" {
		t.Fatal(directory, err)
	}
	t.Setenv("SADOKU_COMMENTS_DIR", "/override")
	directory, err = CommentsDirectory()
	if err != nil || directory != "/override" {
		t.Fatal(directory, err)
	}
}

func TestPreviewCommentsDatabasePath(t *testing.T) {
	root := t.TempDir()
	t.Setenv(previewRootEnv, root)
	explicitDir := filepath.Join(root, "explicit")
	for _, tc := range []struct{ name, source, override, directory string }{
		{name: "bundled source", directory: filepath.Join(root, "comments")},
		{name: "custom source", source: "README.md", directory: filepath.Join(os.TempDir(), "sadoku-comments")},
		{name: "explicit database for bundled source", override: explicitDir, directory: explicitDir},
		{name: "explicit database for custom source", source: "README.md", override: explicitDir, directory: explicitDir},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv(previewSourceEnv, tc.source)
			t.Setenv("SADOKU_COMMENTS_DIR", tc.override)
			path, err := CommentsDatabasePath()
			if want := filepath.Join(tc.directory, "sadoku.sqlite3"); err != nil || path != want {
				t.Fatalf("comments database path = %q, %v, want %q", path, err, want)
			}
		})
	}
}

func TestSettingsRejectInvalidValues(t *testing.T) {
	valid := func() Settings { s := Defaults(); s.Theme = "dark"; s.CodeWrap = "wrap"; return s }
	for name, change := range map[string]func(*Settings){
		"theme":                func(s *Settings) { s.Theme = "system" },
		"code wrap":            func(s *Settings) { s.CodeWrap = "invalid" },
		"small font":           func(s *Settings) { s.FontScale = 0.5 },
		"large font":           func(s *Settings) { s.FontScale = 2 },
		"NaN font":             func(s *Settings) { s.FontScale = math.NaN() },
		"negative depth":       func(s *Settings) { s.MaxDepth = -1 },
		"zero files":           func(s *Settings) { s.MaxFiles = 0 },
		"parent exclusion":     func(s *Settings) { s.ExcludedDirectories = []string{".."} },
		"nested exclusion":     func(s *Settings) { s.ExcludedDirectories = []string{"a/b"} },
		"duplicate exclusions": func(s *Settings) { s.ExcludedDirectories = []string{".git", ".git"} },
		"empty extensions":     func(s *Settings) { s.MarkdownExtensions = []string{} },
		"duplicate extensions": func(s *Settings) { s.MarkdownExtensions = []string{".md", ".MD"} },
		"invalid extension":    func(s *Settings) { s.MarkdownExtensions = []string{"md"} },
	} {
		t.Run(name, func(t *testing.T) {
			settings := valid()
			change(&settings)
			if err := Validate(settings, true); err == nil {
				t.Fatalf("accepted invalid settings: %+v", settings)
			}
		})
	}
}
func TestAtomicWriteDoesNotTruncateOnFailure(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "existing")
	if err := os.Mkdir(path, 0700); err != nil {
		t.Fatal(err)
	}
	child := filepath.Join(path, "keep")
	if err := os.WriteFile(child, []byte("old"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := AtomicWrite(path, []byte("replacement"), 0600); err == nil {
		t.Fatal("replaced directory")
	}
	b, err := os.ReadFile(child)
	if err != nil || string(b) != "old" {
		t.Fatal("lost contents", err)
	}
	entries, err := os.ReadDir(root)
	if err != nil || len(entries) != 1 {
		t.Fatal("temporary file was not cleaned up", err)
	}
}

func TestSavePreservesMalformedConfiguration(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	t.Setenv("APPDATA", "")
	contents := []byte("theme_mode = [broken")
	if err := AtomicWrite(Path(), contents, 0600); err != nil {
		t.Fatal(err)
	}
	read, extra, err := Read()
	if err != nil || !reflect.DeepEqual(read, Defaults()) || len(extra) != 0 {
		t.Fatalf("malformed configuration should use defaults: %+v %+v %v", read, extra, err)
	}
	settings := Defaults()
	settings.Theme = "dark"
	settings.CodeWrap = "wrap"
	if err := Save(settings); err == nil {
		t.Fatal("overwrote malformed configuration")
	}
	actual, err := os.ReadFile(Path())
	if err != nil || string(actual) != string(contents) {
		t.Fatal("original configuration changed", err)
	}
}

func TestConfigurationWithoutHomeUsesWorkingDirectoryForComments(t *testing.T) {
	for _, name := range []string{"HOME", "APPDATA", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "SADOKU_COMMENTS_DIR", "MDVIEW_COMMENTS_DIR"} {
		t.Setenv(name, "")
	}
	if path := Path(); path != "" {
		t.Fatalf("config location without home: %q", path)
	}
	settings, _, err := Read()
	if err != nil {
		t.Fatal(err)
	}
	settings.Theme, settings.CodeWrap = "dark", "wrap"
	if err := Save(settings); err == nil || err.Error() != "Cannot locate the Sadoku config file." {
		t.Fatalf("save without config location: %v", err)
	}
	cwd, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	path, err := CommentsDirectory()
	if err != nil || path != filepath.Join(cwd, ".sadoku", "comments") {
		t.Fatalf("comments without home: %q %v", path, err)
	}
}
