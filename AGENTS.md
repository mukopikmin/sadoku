# Agent Instructions for Sadoku

These instructions apply to the entire repository.

## Quality control

- Use the [Test workflow](.github/workflows/test.yml) as the source of truth. Run
  required checks relevant to the change before submitting it. This section
  takes precedence over the other repository instructions.
- Immediately before creating a PR, re-read the workflow and run every check in
  its primary test job in order on the final committed tree, regardless of scope.
  Run additional platform-specific jobs supported by the environment. Create the
  PR only after the final checks pass. If an environment limitation prevents a
  required check, identify it before attempting to create the PR and report the
  check as unverified. Report failed and incomplete checks accurately.
- Add focused tests for application behavior changes, including relevant failure
  and recovery paths. A build alone is insufficient. For behavior-preserving
  refactors, run the affected checks.
- Preview sample data and seed values alone need no new tests unless requested.
  Validate them with shell syntax checks and the existing CLI. Seed control flow
  or error handling changes may need focused tests.
- For GitHub Actions configuration and embedded scripts, add or expand tests
  only when requested. Use formatting, workflow linting, and required CI checks.
- Prefer behavioral tests through public functions, HTTP requests, or rendered
  UI. Use temporary files and ephemeral or reserved loopback ports. Tests must
  never open a real browser or depend on external network services.
- When changing generated archives or binaries, verify the relevant `make build`,
  `make dist`, or installation path as well as unit tests.

## Implementation

- Prefer simple control flow, explicit props and data flow, narrow operations,
  and existing APIs. Add abstractions, dependencies, registries, cross-tree
  portals, or infrastructure only to meet concrete requirements that direct
  composition cannot reasonably satisfy.
- Give state one owner and derive values where practical. Keep independent
  lifecycles such as editing and saving independent. Use refs with a clear role
  when event timing requires them. Avoid mirrored caches, redundant flags, and
  effects that only synchronize duplicate state.
- Scope validation and writes to the operation. A width-only update should
  validate and update those widths directly. Share focused invariants across
  operations and layers.
- Before submitting, remove unused exposed actions, duplicate checks and state,
  unnecessary branches or full-state work, and speculative abstractions. Explain
  any concrete constraint requiring remaining complexity in the PR description.
  Preserve validation, ownership checks, concurrency protection, transactions,
  migration safety, and behavioral coverage when simplifying.

## Build and tooling

- Use the [Makefile](Makefile) for Go, release, and npm tasks. Run `make deps` to
  install protocol and UI dependencies from lockfiles. Keep `package.json`
  scripts limited to npm and Node tooling. `src/proto/package.json` declares
  dependencies only. Define shared commands in Make and keep both Node lockfiles
  consistent with dependency changes.
- Run `make build-client` before Go builds or tests that need embedded UI assets.
  The regular server targets build them automatically. Generate Go and
  TypeScript RPC bindings together with `make proto-generate`.
- Keep generated client assets, `src/ui/dist/`, `src/server/internal/ui/dist/`,
  root `dist/`, `sadoku`, and `THIRD_PARTY_NOTICES.md` out of commits. Generate
  client assets with `make build-client` and edit their sources.
- Use oxfmt for preview TypeScript, generated bindings, and the Node action test.
  Run `make lint-client` for oxlint on handwritten TypeScript and React Hooks.
- Keep build, source installation, and notice tools in
  `src/server/internal/tooling/`, entered through `src/server/cmd/sadoku-tools/`.
  Tooling tests may run `scripts/`. The inline GitHub JavaScript action test uses
  Node. Keep release validation and approval gates when changing tooling.
- See [development](docs/development.md) for tool setup and specialized commands.

## Go server and proxy

### Server architecture

Keep the production server and CLI in Go. Keep `src/server/cmd/sadoku/main.go`
thin and compose the application in `src/server/internal/server/app.go`. Use the
standard library for runtime facilities and chi for routing. Do not reintroduce
the TypeScript server or its tests.

Under `src/server/internal/server/`, keep `usecase/` and `query/` at the same
layer. Neither package imports the other in production code. In both packages,
group related entry points in files by feature, such as documents or tags.

- Keep shared domain data and business rules in `model/` as plain data and
  functions. This package depends only on the standard library.
- Keep workflows and the preview `Session`, including its state and preparation,
  in `usecase/`. Put new operations that change application state here, even
  when they look like reads. For example, `Session.ListComments` can save
  updated comment positions.
- Define narrow repository interfaces by model in `usecase/`, such as
  `DocumentRepository` and `RevisionRepository`. Compose dependencies there
  only as needed by a workflow. Keep the fields of `SessionRepositories` typed
  by their individual interfaces.
- Implement model persistence in `repository/`, including reads needed by
  workflows. One concrete repository can satisfy several interfaces. Keep
  database setup and migrations in `db/`.
- Put read-only SQL and query-specific result types in `query/`. Queries can
  join and aggregate across models. Reuse shared model types where they fit.
- Keep command dispatch and browser launch in `cli/` and routing and protocol
  adaptation in `http/` and `http/api/`. Call queries directly for pure reads
  and use cases for workflows. Do not define composite repository interfaces
  in these adapters.

For preview document lists, the HTTP handler gets the ordered documents and
comment storage identities from `Session.DocumentSnapshot`, then passes them
to `Query.PreviewDocuments` to load tags and optional comment progress in
batches. This keeps session decisions in the use case and SQL outside the
session lock.

### Build, test and runtime requirements

- For server changes run `make check-go-format`, `make lint-go`, `make vet`, and
  `make test-server`. For proxy changes run `make proxy-check-format`,
  `make proxy-lint`, and `make proxy-test`. Use the CI golangci-lint version in
  [`.golangci-lint-version`](.golangci-lint-version). Co-locate Go server and
  tooling unit tests as `*_test.go` and put cross-module server tests in
  `src/server/test/integration/`.
- Keep `go.mod` and `go.sum` consistent. SQLite uses `mattn/go-sqlite3` and
  requires `CGO_ENABLED=1` and a C compiler. Build release binaries on Linux.
  Use GCC for Linux and Zig for Windows and macOS as described in the
  [development guide](docs/development.md).
- Preserve HTTP paths, status codes, response fields, and protocol contracts.
  For a contract change update server tests, client conversions, and a behavioral
  client or integration test together. Use `Cache-Control: no-store` for dynamic
  data and `204 No Content` for successful deletes without a response body.
- Write persistent configuration and files atomically using a completed temporary
  file in the destination directory, then rename. Clean up on failure and
  preserve the previous file until the replacement is ready.
- Fetch remote Markdown using the complete URL. Strip queries and fragments
  from persistent identities using the existing source resolver.
- Preserve loopback defaults, escaped Markdown HTML, offline Mermaid, safe file
  paths, and strict request validation.

### Database migrations

- Follow the [migration guide](src/server/internal/server/db/migrations/README.md).
  Preserve `legacy.json` as append-only history and never edit applied statements
  or checksums. Add new migrations to `current.json`. For constraints SQLite
  cannot add with `ALTER TABLE`, rebuild the table in a transaction, preserving
  its name, IDs, foreign keys, defaults, and indexes.
- Before tightening constraints, inspect the previous schema and write paths for
  accepted data the new constraint would reject, including NULLs, missing
  metadata, and inconsistent field combinations. Define a safe migration or
  backfill, or document an actionable diagnosis and repair for each case. When
  trusted historical data may be unavailable, allow continued use of the
  original data or defer the constraint until a compatible transition exists.
  Never invent historical metadata, infer original text from current content, or
  require database deletion or recreation as an upgrade or repair.
- Test fresh and upgraded schema equality, repeat execution, rollback, and
  preservation of related data. Test legacy databases with the rejected cases.
  Verify successful upgrade and preservation for backfills. For operator repair,
  verify diagnosis, unchanged data after failure, repair using available evidence,
  retry, and reopening through the public database startup path. Run
  `make test-migrations` and the required Go checks.

## Preview client

- Follow existing React and TypeScript patterns in `src/ui/`. Keep fetch,
  status handling, and wire-to-model conversions in `src/ui/api/`. Components
  and pages must use those adapters and existing React Query hooks, keys, and
  invalidation helpers for server-backed state.
- Use generated Protobuf types in RPC conversions and library AST types and
  inference in Markdown traversal. Keep raw JSON `unknown` until validated.
  Rely on the decoder for guaranteed primitive types and ranges. Validate domain
  constraints, including IDs, finite and bounded widths, order, counts,
  uniqueness, and correspondence with the displayed document. Validate untrusted
  fields that affect rendering, routing, configuration, or model state at the
  API boundary.
- Prefer narrowing, discriminated unions, and explicit field comparisons to
  `any`, non-null assertions, or casts. For assertions required by library limits,
  keep them at the boundary, document the invariant, and test it. Do not silence
  compiler errors with assertions or suppression comments.
- For handwritten TypeScript changes, run
  `make check-client-types TYPECHECK_FILES="<changed TS/TSX files and focused tests>"`
  alongside relevant checks. It strictly checks those files and their imports.
  Vite and Vitest do not replace it. Report existing dependency errors and keep
  the compiler settings and scope of the reported check accurate.
- Use generated schema constructors for RPC fixtures. Test domain constraints
  and response/document mismatches covered by application validation. Rely on
  decoder coverage for primitive checks.
- Put UI behavior such as validation, asynchronous work, effects, and state
  transitions in focused hooks where practical. Leave rendering and event wiring
  in components. Model mutually exclusive states with discriminated unions that
  expose each state's data and actions, and keep independent state separate.
  Use early returns or named values for complex decisions and avoid nested
  conditional expressions for transitions and layout.
- Use Chakra UI and reuse `src/ui/components/ui/` controls. Prefer toolkit
  variants, palettes, sizes, and text styles. Keep related controls at a common
  size and use `textStyle="label"` for settings labels. Verify rendered
  dimensions and both themes before changing shared styles. Add overrides only
  when toolkit options cannot meet a concrete requirement, explain them in the
  PR, and remove unused ones. Use `src/ui/theme.ts` semantic tokens for light
  and dark colors instead of hard-coded theme colors in feature components.
- Let parent `Stack` and `Flex` components own spacing with `gap`. Avoid spacing
  wrappers and redundant margins, render optional content as optional children,
  and use consistent container padding. Use gaps around controls and padding
  within them. Prefer toolkit measurement hooks such as `useElementRect`.
  Reserve the measured height of fixed controls like the ActionBar in document
  flow, including safe areas, and account for wrapping and font size changes.
- Stack Markdown blocks with a consistent `gap` and keep individual blocks free
  of spacing margins. Add extra vertical space as internal padding in the
  selectable comment-highlight area of the block.
  Keep the [README Markdown summary](README.md#markdown) and tests current when
  support changes.

### Client tests

- Use Vitest and Testing Library in `src/ui/test/`. Follow the
  [client test guide](src/ui/test/README.md) for test environments and helpers.
- Prioritize hook tests for exposed states and actions, branching, validation,
  effects, async work, and errors. Add component or integration tests for
  interactions, accessibility, DOM integration, and behavior that hooks cannot
  verify. Preserve useful behavioral coverage.
- Test semantic DOM, accessible roles and names, content, and interactions.
  Avoid cosmetic assertions on exact styling, CSS tokens, generated classes,
  or stylesheet text. Verify user-selected settings and functional layout
  calculations in behavioral or hook tests.

## GitHub and releases

- Follow the [release skill](.agents/skills/sadoku-release/SKILL.md) and obtain
  approval before pushing a stable version tag. The tag-triggered Release
  workflow owns validation, tests, builds, provenance, notes, and publication.
- Pin third-party Actions to full commit hashes with release tag comments and
  keep workflow permissions minimal.
- Write commits, PR descriptions, and GitHub issue comments in English unless
  requested otherwise. Avoid unnecessary PR prefixes such as `[codex]`. For work
  started to resolve an issue, include `Closes #<issue_number>` or equivalent in
  the PR description.
- Prefer CLI tools for repository management, investigation, and verification.
  Search with `rg` or `rg --files`. Retry failed sandboxed `gh auth status` with
  network access or escalation. Use GitHub MCP if authenticated `gh` is
  unavailable. Ask for user intervention only when neither is available, and
  ask for reauthentication only after a retry confirms an invalid or expired
  token. Git remote authentication is separate from `gh` authentication.
- Preserve unrelated working-tree changes.

## Documentation and APM skills

- Keep the root `README.md` focused on what Sadoku does, installation and
  updates, basic review usage, key capabilities and limitations, a brief
  settings and storage summary, and developer prerequisites and core commands.
  Show one `sadoku start` example and how to leave the first comment.
- Update the README for a feature change only when it affects one of those
  essentials. Revise the existing summary or link in place and remove any
  guidance it supersedes.
- Use the closest existing document under `docs/` for step-by-step UI
  instructions, additional examples, and troubleshooting. Keep storage paths
  and configuration examples in `docs/configuration.md`, specialized CLI and
  agent workflows in `docs/cli-and-agents.md`, build and tooling details in
  `docs/development.md`, and stable release operations in `docs/releases.md`.
  Use CLI help for commands and flags. Keep preview and review workflows in
  [the review guide](docs/review.md).
- Before finishing a README change, review each addition against the essentials
  above. Move details that belong in a reference, replace repeated material
  with a link where needed, and verify links for any moved or deleted content.
- Task plans, investigations, migration reports, and verification notes may be
  committed under [`docs/work/`](docs/work/README.md). Start each with its
  purpose, related issue or PR (or explicitly state that none is recorded), and
  a concrete deletion condition. Before finishing related work, check that
  condition, move durable knowledge to maintained docs or a README beside the
  code or fixtures, and delete the note once the condition is met.
- For additions, removals, or changes under `skills/`, bump the root `apm.yml`
  package version in the same PR. Use MINOR for new skills or compatible
  capabilities, PATCH for corrections, and explicitly flag breaking changes and
  choose the appropriate version before submission. Before creating or updating
  a PR, compare `skills/` and `apm.yml` with the base branch. Use one version bump
  per PR. A skills package bump needs no Sadoku application release.
