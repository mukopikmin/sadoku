# Sadoku

Sadoku is a local Markdown review tool. Open a file, directory, or URL in your
browser, read the rendered Markdown, and leave comments without changing the
source document. Comments are saved locally.

## Install

**mise (Linux x64 / macOS arm64 / Windows x64)**

```sh
mise use -g github:mukopikmin/sadoku
mise exec -- sadoku --version
```

Update with `mise upgrade github:mukopikmin/sadoku`.

**Linux x64 / macOS arm64:**

```sh
curl -fsSL https://raw.githubusercontent.com/mukopikmin/sadoku/main/scripts/install.sh | sh
```

**Windows x64 (PowerShell):**

```powershell
irm https://raw.githubusercontent.com/mukopikmin/sadoku/main/scripts/install.ps1 | iex
```

The Linux and macOS install script places `sadoku` in `$HOME/.local/bin`.
Make sure that directory is on `PATH`. For script installations, update with
`sadoku update`.

## Usage

```sh
sadoku start README.md
sadoku start ./docs
sadoku start https://example.com/README.md
sadoku start https://github.com/<owner>/<repo>/pull/<number>
```

Sadoku opens your browser at `127.0.0.1:3334` (or the next available port).
Use `--no-open` to start without opening a browser, or `--port 4000` to choose
the starting port. `--no-sync` disables automatic external updates. Use **Reload
preview** in a document or **Reload document list** in the list to fetch updates
manually. The server then runs until Ctrl+C.
Run `sadoku --help` to list commands and `sadoku start --help` for preview options.
On Linux and macOS, installation and updates register [Tab completion](docs/cli-and-agents.md#shell-completion)
for Bash and Zsh where the shell can discover it.

### Review

- Use the **+** button beside a document block to comment. Comments support
  Markdown and replies; discussions can be resolved and reopened. Use the up/down
  arrows in the bottom toolbar to move between visible comment locations.
  Comments appear in the right margin when space is available. **Wide layout**
  uses the full window for the document and comments. Select a comment icon
  to find its card, or select the card’s line number to return to the passage.
  When there is not enough room in the margin, comments appear below their
  passages. Inline comments on table rows appear below the table. Select a row
  and use its comment icon to find its thread, or focus the row and press
  **Enter**. Enable **Inline comments** in **Settings** to use that layout at
  any width.
- **Documents** and **Comments** show how many threads are resolved and how many
  remain for each document. The **Comments** tab shows the remaining count.
- Use **Changes** to compare with the previous saved snapshot, or **Revisions**
  to browse history and restore a local file. Remote documents are read-only.
- Directory previews let you browse and create Markdown files. Use **Search
  documents** to filter by a title or a path relative to the preview root.
  Search works alongside tag filters. Use **Reload document list** next to
  **Documents** to detect files added, removed, or restored on disk. Discovery
  limits can be changed in **Settings → Directory discovery**.
- For GitHub PRs, install the [GitHub CLI](https://cli.github.com/) and run
  `gh auth login`. **Save to GitHub review** adds a comment to your pending review;
  finish or discard it on GitHub. Nothing is submitted automatically.
  See [GitHub export details](docs/github-comment-export.md) for limitations.

Comments can also be managed from the terminal and coding agents. See
[CLI and coding agents](docs/cli-and-agents.md) for commands and skills to
initialize documents, post AI review comments, and act on human feedback.

### Markdown

Supports GitHub Flavored Markdown, including tables, task lists, and syntax
highlighting, plus GitHub-style alerts (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`,
and `CAUTION`) and Mermaid diagrams rendered offline. You can comment on
individual lines of quoted text, table headers, and table rows. Shift-click to
select a range. Raw HTML is escaped; footnotes, definition lists, and math/LaTeX
are not supported.
The Raw Markdown dialog highlights the selected source.

In GitHub PR previews, Markdown images can reference files in the PR's head commit
using paths relative to the document or the repository root.

Comments and replies support Markdown with GitHub-style line breaks;
Mermaid diagrams render only in documents.
In a local preview, choose **Apply suggestion** in a comment or reply and
confirm to replace the selected lines with the contents of its `suggest` code
block. Applying the suggestion also resolves the comment. The selected text
must still match the original comment selection.

Web links have an external-link icon. Long URLs displayed as link text are
shortened to fit while keeping the full hostname visible. Hover over a URL to
see the full address, or use the browser’s link menu to copy it.
Table columns can be resized by dragging or using the arrow keys on a focused
header boundary. Widths are saved; use **Reset column widths** for automatic sizing.
Tables fit the document column by default and scroll horizontally when they
exceed the available width.
Japanese fonts are bundled; see [font licenses](src/ui/public/fonts/noto-sans-jp/README.md).

### Settings and storage

Appearance and review settings are available under **Settings**. Turn on
**Wide layout** to use the available width throughout the preview. With
**Wide layout** off, turn on **Wide tables** to let standalone tables extend
past the text column.
Comments, instructions, memories, and table widths are saved in
`sadoku.sqlite3` under:

- macOS: `~/Library/Application Support/sadoku/comments`
- Linux: `$XDG_DATA_HOME/sadoku/comments` or `~/.local/share/sadoku/comments`
- Windows: `%APPDATA%\sadoku\comments`

Set `SADOKU_COMMENTS_DIR` to change the storage directory. Settings are stored in
`$XDG_CONFIG_HOME/sadoku/config.toml` (default `~/.config/sadoku/config.toml`) on
macOS/Linux, or `%APPDATA%\sadoku\config.toml` on Windows.

Set frequently used `sadoku start` options in `[start]` in that file. Place the
directory discovery limits above `[start]` to keep them at the top level.

```toml
directory_max_depth = 2
directory_max_files = 20

[start]
host = "127.0.0.1"
port = 4000
no_open = true
keep_alive = false
no_sync = false
trust_forwarded_prefix = false
```

Each explicit CLI option overrides its configured value for that run. For
example, `sadoku start README.md --port 4500 --no-open=false` starts looking for
an available port at 4500 and opens the browser. Use `=false` on the corresponding
CLI flag to turn off a configured boolean. Use `--max-depth` and `--max-files` to
override the directory discovery limits.

`sadoku start` checks the configuration before applying CLI overrides. If the
TOML is malformed, a `[start]` key is unknown, or a setting has an invalid value,
the command stops and prints the error with the configuration file path.

## Development

Requires GNU Make, Go 1.27.3 or later, Node.js matching
[`src/proto/package.json`](src/proto/package.json), and a C compiler for SQLite
(GCC and libc headers on Linux, Xcode Command Line Tools on macOS, or MinGW-w64
GCC on Windows).
Make enables CGO for backend tasks.
Lint checks also require the golangci-lint version pinned in
[`.golangci-lint-version`](.golangci-lint-version).

```sh
make deps                       # install dependencies from lockfiles
make start ARGS=README.md        # run locally
make build VERSION=0.0.0-dev      # build a binary with embedded client assets
make check                      # formatting, oxlint, and golangci-lint
make test                       # server, client, action, and proxy tests
```

Build, server test, server lint, and vet targets build the client assets first.
The resulting binary runs without Go or Node.js installed.

See [development details](docs/development.md) for lint setup, code generation,
and operations guides, and [AGENTS.md](AGENTS.md) for contribution rules.
