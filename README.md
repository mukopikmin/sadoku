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

### Linux arm64

The current stable release, v0.19.0, has no Linux arm64 archive. Once the
[nightly release](https://github.com/mukopikmin/sadoku/releases/tag/nightly)
lists `sadoku-nightly-linux-arm64.tar.gz`, install it with the nightly channel.

```sh
curl -fsSL https://raw.githubusercontent.com/mukopikmin/sadoku/main/scripts/install.sh | sh -s -- --nightly
sadoku --version
```

Until the nightly archive is published, install from source on Linux arm64.
Install Git and the development prerequisites below, including GCC and libc
development headers (for example, `build-essential` on Debian or Ubuntu).

```sh
git clone https://github.com/mukopikmin/sadoku.git
cd sadoku
make deps
make install
"$HOME/.local/bin/sadoku" --version
```

Use the stable shell installer above once the latest stable release includes a
Linux arm64 archive.

## Usage

```sh
sadoku start README.md
```

Click **+** beside a block in the browser to leave a comment. Use **Changes** to
compare snapshots or **Revisions** to browse history and restore a local file.
`sadoku start` also accepts directories, Markdown URLs, and GitHub pull request
URLs. Remote documents are read-only.

Sadoku opens your browser at `127.0.0.1:3334` (or the next available port).
Use `--no-open` to start without opening a browser, or `--port 4000` to choose
the starting port. `--no-sync` disables automatic external updates. Use **Reload
preview** in a document or **Reload document list** in the list to fetch updates
manually. The server then runs until Ctrl+C. On Linux and macOS, installation
and updates register [Tab completion](docs/cli-and-agents.md#shell-completion)
for Bash and Zsh where the shell can discover it.
Run `sadoku --help` for commands.

Run `sadoku start --help` for preview options. See the [review guide](docs/review.md)
for navigation and comment workflows. For GitHub PR previews, install the
[GitHub CLI](https://cli.github.com/) and run `gh auth login`. Select one or
more comments to save them to your pending review. For terminal and agent
workflows, see [CLI and coding agents](docs/cli-and-agents.md). For GitHub
export details, see [GitHub comment export](docs/github-comment-export.md).

### Markdown

Documents support GitHub Flavored Markdown, syntax highlighting, GitHub-style
alerts, offline Mermaid diagrams, and resizable tables. You can comment on table rows and individual lines of quotes.
Comments and replies support Markdown with GitHub-style line breaks. Raw HTML
is escaped. Unsupported extensions include footnotes, definition lists, and
math/LaTeX. Sadoku bundles [Japanese fonts](src/ui/public/fonts/noto-sans-jp/README.md).

Local Markdown documents can display raster images such as PNG and JPEG using
paths relative to the document, for example `![Screenshot](./images/screen.png)`.
Keep the images inside the folder opened in Sadoku, or inside the document's
folder when opening a single file.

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

To cross-build the Linux arm64 archive on Ubuntu x64, also install Zig 0.15.2
and put `zig` on `PATH`. After `make deps`, run the following command.

```sh
make dist TARGET=linux-arm64 CC="$PWD/scripts/zig_cc.sh" VERSION=0.0.0-dev
```

See the [development guide](docs/development.md) for platform requirements,
linting, and additional Make targets.
