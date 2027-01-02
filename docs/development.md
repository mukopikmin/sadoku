# Development

See the [README development section](../README.md#development) for prerequisites
and basic commands, and [AGENTS.md](../AGENTS.md) for contribution and validation
requirements. Run Make targets from the repository root. The [Makefile](../Makefile)
includes [protocol](../src/proto/tasks.mk) and [proxy](../src/proxy/tasks.mk) targets.

## Build and validate

```sh
make lint-go                     # lint the server, CLI, and repository tooling
make proxy-lint                  # lint the independent proxy module
make test-tools                  # repository tooling tests
make build TARGET=windows-x64 OUTPUT=sadoku.exe VERSION=1.2.3 # on Windows
make install VERSION=1.2.3        # source installation on macOS/Linux
make dist VERSION=1.2.3           # archive for the current platform
make notices
```

Install the official [golangci-lint binary](https://github.com/golangci/golangci-lint/releases)
for the version pinned in [`.golangci-lint-version`](../.golangci-lint-version)
and put it on `PATH` before running lint or `make check`. Set `GOLANGCI_LINT`
to use a binary at another path. CI installs the same pinned version.
The shared [configuration](../.golangci.yml) defines the enabled linters and
exceptions. Tests are included; generated code is excluded. Keep error discards
local and explicit. Linter suppressions must name the check and explain why it
is necessary; check errors for persistent writes and test fixture creation.
Cross-platform vet checks are available through `make vet-cross`.

Release binaries include SQLite and run without a separate SQLite installation.
Archive creation supports `darwin-arm64`, `linux-arm64`, `linux-x64`, and
`windows-x64`. Stable and nightly workflows build all four archives on Ubuntu
22.04 x64. GCC builds the host tools and the static Linux x64 binary.
[`scripts/zig_cc.sh`](../scripts/zig_cc.sh) selects the Zig 0.15.2 C compiler
target for Linux arm64 (musl), Windows, and macOS.
Each archive lists Go dependencies for its target OS, architecture and build tags.
The macOS build uses Go's internal linker. To reproduce a cross-build on
Linux with `zig` on `PATH`, run
`make dist TARGET=darwin-arm64 CC="$PWD/scripts/zig_cc.sh" VERSION=1.2.3`
or substitute `TARGET=linux-arm64` or `TARGET=windows-x64`.

CI checks each archived binary's OS, architecture, CGO and SQLite dependency,
then verifies the combined checksums. It runs the version, SQLite, and shell
completion smoke tests for both Linux binaries, using QEMU for arm64.
SQLite extension loading is disabled in all distribution builds.
Nightly builds use
`make dist VERSION=nightly BINARY_VERSION=nightly-YYYYMMDD-COMMIT`.

Install the pinned Go protobuf generators with `make proto-tools` before
`make proto-check`; ensure `$(go env GOPATH)/bin` is on `PATH`. Go and TypeScript
bindings share `src/proto/sadoku/preview/v1/preview.proto`.

Run `make fmt-client` to format preview TypeScript, generated bindings, and the
Node action test with oxfmt. `make check-client-format` checks those files and
`make lint-client` excludes generated bindings. Go formatting uses `gofmt`.
See the [client test guide](../src/ui/test/README.md) for Vitest environments and
the [migration guide](../src/server/internal/server/db/migrations/README.md#reproducibility)
for database verification.

For handwritten TypeScript changes, also run strict compiler checking on the
changed files and their focused tests, for example:

```sh
make check-client-types TYPECHECK_FILES="src/ui/api/tableLayouts.ts src/ui/models/tableLayout.ts src/ui/test/tableLayout.test.ts"
```

The target uses the lockfile-pinned TypeScript compiler without emitting files.
It checks the listed entry files and their transitive imports, and is run
separately from CI.

## Distroless container

Build the `distroless` target for a shell-free image that runs Sadoku as a
non-root user. From the repository root, run these commands and open
<http://localhost:8080> to review the bundled Markdown fixtures.

```sh
docker build --target distroless -t sadoku-distroless .
docker run --rm -p 127.0.0.1:8080:8080 sadoku-distroless
```

To review your own Markdown, mount a directory readable by UID 65532 and pass
a `start` command.

```sh
docker run --rm -p 127.0.0.1:8080:8080 \
  --mount "type=bind,src=$PWD,dst=/documents,readonly" \
  sadoku-distroless start /documents --host 0.0.0.0 --port 8080 --no-open
```

Comments are stored in `/tmp/sadoku-comments` inside the container. Mount a
volume there that is writable by UID 65532 to keep comments across runs.
The default Docker build produces the [PR preview image](pr-preview.md),
which prepares sample comments and revision history at startup.

## Operations guides

- [Preview sample data](preview.md) for local demos.
- [PR previews](pr-preview.md) for hosted preview setup and operation.
- [Revision proxy](../src/proxy/README.md) for proxy configuration and deployment.
- [Stable releases](releases.md) for approval, tag metadata, and workflow safeguards.
- [Work documents](work/README.md) for task notes and their lifecycle.

## Nightly builds

For nightly builds, pass `--nightly` to `scripts/install.sh` or `-Nightly` to
`scripts/install.ps1`; update with `sadoku update --channel nightly`.

## Source layout

`src/server/` owns the Go application module, entry points, internal server and
repository tooling, generated Go bindings, and integration tests.
`src/ui/` owns the browser client and generated TypeScript bindings.
`src/proxy/` remains an independent Go module. `src/proto/` owns protobuf
schemas, Buf configuration, and Node-based generation tools.

See the [RPC adapter boundary](../src/server/internal/server/http/api/README.md)
and [legacy HTTP fixture rules](../src/server/internal/server/http/testdata/README.md)
for protocol conversion and compatibility test maintenance.

The root Makefile coordinates these applications. Client builds copy browser
assets into `src/server/internal/ui/dist/` for Go embedding; neither copy
of the generated assets is committed.
