# Sadoku

Sadoku is a local Markdown review tool. Open a file, directory, or URL in your
browser, read the rendered Markdown, and leave comments without changing the
source document. Comments are saved locally.

## Install

**Linux x64 / macOS arm64:**

```sh
curl -fsSL https://raw.githubusercontent.com/mukopikmin/sadoku/main/scripts/install.sh | sh
```

**Windows x64 (PowerShell):**

```powershell
irm https://raw.githubusercontent.com/mukopikmin/sadoku/main/scripts/install.ps1 | iex
```

On Linux and macOS, make sure `$HOME/.local/bin` is on `PATH`.
Update with `sadoku update`.

## Usage

```sh
sadoku start README.md
```

Click **+** beside a block in the browser to leave a comment. Use **Changes** to
compare snapshots or **Revisions** to browse history and restore a local file.
`sadoku start` also accepts directories, Markdown URLs, and GitHub pull request
URLs. Remote documents are read-only.

Run `sadoku --help` for commands and options. For terminal and agent workflows,
see [CLI and coding agents](docs/cli-and-agents.md). For GitHub setup and how to
save comments to a pending review, see [GitHub comment export](docs/github-comment-export.md).

### Markdown

Documents support GitHub Flavored Markdown, syntax highlighting, GitHub-style
alerts, offline Mermaid diagrams, and resizable tables with row-level comments.
Comments and replies support Markdown with GitHub-style line breaks. Raw HTML
is escaped. Unsupported extensions include footnotes, definition lists, and
math/LaTeX. Sadoku bundles [Japanese fonts](src/ui/public/fonts/noto-sans-jp/README.md).

### Settings and storage

Use **Settings** for appearance and review preferences. Sadoku saves review data
in `sadoku.sqlite3` and preferences in `config.toml`. See [configuration and storage](docs/configuration.md)
for file locations and startup defaults.

## Development

Requires GNU Make, Go 1.27.3 or later, a C compiler for SQLite, and the Node.js
version specified in [`src/proto/package.json`](src/proto/package.json).

```sh
make deps
make start ARGS=README.md
make build VERSION=0.0.0-dev
make test
```

See the [development guide](docs/development.md) for platform requirements,
linting, and additional Make targets.
