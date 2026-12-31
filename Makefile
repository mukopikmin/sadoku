.DEFAULT_GOAL := build
SHELL := sh

GO ?= go
NPM ?= npm
NODE ?= node
GOLANGCI_LINT ?= golangci-lint
export CGO_ENABLED := 1
VERSION ?= 0.0.0-dev
OUTPUT ?=
TARGET ?=
BINARY_VERSION ?= $(VERSION)
ARGS ?=
TYPECHECK_FILES ?=
# go -C also changes the program's working directory; restore the repository root.
RUN_FROM_ROOT = "sh -c 'cd ../..; exec \"\$$@\"' sh"
# The timeout covers an entire package. Windows runners need more time for
# SQLite migrations and other disk writes, especially with the race detector.
GO_TEST_TIMEOUT ?= $(if $(filter Windows_NT,$(OS)),10m,120s)
GO_TEST_FLAGS ?= -race -count=1 -timeout=$(GO_TEST_TIMEOUT)
GO_SOURCES := src/server/cmd src/server/internal src/server/internal/ui/assets.go src/server/internal/gen src/server/test/integration

.PHONY: deps build-client test-client test-actions fmt-client check-client-format check-client-types lint-client \
 build build-server install dist notices run start test test-server test-server-with-assets \
 test-tools test-migrations test-install test-install-with-assets check vet vet-cross lint lint-go \
 fmt fmt-go fmt-check check-go-format

deps:
	$(NPM) --prefix src/proto ci --ignore-scripts
	$(NPM) --prefix src/ui ci

build-client:
	$(NPM) --prefix src/ui run build
	rm -rf src/server/internal/ui/dist
	mkdir -p src/server/internal/ui
	cp -R src/ui/dist src/server/internal/ui/dist

test-client:
	$(NPM) --prefix src/ui test

test-actions:
	$(NODE) --test .github/tests/pr_preview_comment_test.mts

fmt-client:
	$(NPM) --prefix src/proto exec --no -- oxfmt ".github/tests/*.mts" "src/ui/**/*.{ts,tsx}"

lint-client:
	$(NPM) --prefix src/proto exec --no -- oxlint --deny-warnings --report-unused-disable-directives .github/tests src/ui

check-client-format:
	$(NPM) --prefix src/proto exec --no -- oxfmt --check ".github/tests/*.mts" "src/ui/**/*.{ts,tsx}"

# Check changed files and their imports; this is not a repository-wide CI gate.
check-client-types:
	$(if $(strip $(TYPECHECK_FILES)),,$(error Specify TYPECHECK_FILES with the TypeScript files and focused tests to check))
	$(NPM) --prefix src/ui exec --no -- tsc --noEmit --strict --skipLibCheck --esModuleInterop --jsx react-jsx --target es2023 --module esnext --moduleResolution bundler $(TYPECHECK_FILES)

build: build-client
	$(MAKE) build-server

# Client assets must already exist; container builds supply them from a separate stage.
build-server:
	$(GO) -C src/server run ./cmd/sadoku-tools build --version "$(VERSION)" $(foreach target,$(TARGET),--target "$(target)") $(if $(OUTPUT),--output "$(OUTPUT)")

install: build-client
	$(GO) -C src/server run ./cmd/sadoku-tools install --version "$(VERSION)"

dist: build-client
	$(GO) -C src/server run ./cmd/sadoku-tools dist --version "$(VERSION)" --binary-version "$(BINARY_VERSION)" $(foreach target,$(TARGET),--target "$(target)")

notices: build-client
	$(GO) -C src/server run ./cmd/sadoku-tools notices

run: build-client
	$(GO) -C src/server run -exec $(RUN_FROM_ROOT) ./cmd/sadoku $(ARGS)

start: build-client
	$(GO) -C src/server run -exec $(RUN_FROM_ROOT) ./cmd/sadoku start $(ARGS)

test: test-server test-client test-actions proxy-test

test-server: build-client
	$(MAKE) test-server-with-assets

# CI builds assets once before running these targets. Keep the default targets
# building the client so local runs cannot silently use stale embedded assets.
test-server-with-assets:
	$(GO) -C src/server test $(GO_TEST_FLAGS) ./...

test-migrations: build-client
	$(GO) -C src/server test $(GO_TEST_FLAGS) -v ./internal/server/db

test-tools:
	$(GO) -C src/server test -race -count=1 ./internal/tooling
	$(NODE) --test .github/tests/pr_preview_comment_test.mts

test-install: build-client
	$(MAKE) test-install-with-assets

test-install-with-assets:
	@set -eu; install_home=$$(mktemp -d); \
	trap 'rm -rf "$$install_home"' EXIT; \
	GOMODCACHE="$$($(GO) env GOMODCACHE)" GOCACHE="$$($(GO) env GOCACHE)" \
	BASH_COMPLETION_USER_DIR="$$install_home/bash-completion" FPATH="$$install_home/zsh" \
	HOME="$$install_home" $(GO) -C src/server run ./cmd/sadoku-tools install --version 0.0.0-ci; \
	test "$$("$$install_home/.local/bin/sadoku" --version)" = "sadoku 0.0.0-ci"; \
	test -s "$$install_home/bash-completion/completions/sadoku"

check: fmt-check lint

lint: lint-client lint-go proxy-lint

lint-go: build-client
	cd src/server && $(GOLANGCI_LINT) run --config ../../.golangci.yml ./...

vet: build-client
	$(GO) -C src/server vet ./...

# Repository tooling needs native SQLite CGO APIs; cross-check application Go code.
vet-cross: vet
	CGO_ENABLED=0 GOOS=windows GOARCH=amd64 $(GO) -C src/server vet ./cmd/sadoku ./internal/server/... ./internal/ui/... ./internal/gen/... ./test/integration/...
	CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 $(GO) -C src/server vet ./cmd/sadoku ./internal/server/... ./internal/ui/... ./internal/gen/... ./test/integration/...

fmt: fmt-go fmt-client

fmt-go:
	gofmt -w $(GO_SOURCES) src/proxy

fmt-check: check-go-format check-client-format proxy-check-format

check-go-format:
	test -z "$$(gofmt -l $(GO_SOURCES))"

include src/proto/tasks.mk
include src/proxy/tasks.mk
