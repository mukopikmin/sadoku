# Legacy CLI output fixtures

`legacy_cli.json` contains 178 sequential command transcripts captured by
running `runCli` from commit `368b47eb1ae18a84d428ce4367d25cb815584968`, the
last TypeScript backend before the Go migration. The reference implementation
was extracted to a temporary directory; it is not needed to run these Go tests.

Each entry records arguments, stdout, stderr, and the exit code. Optional
`files` entries edit the Markdown fixture before a command, exercising comment
rebasing and deleted source lines. The initial `doc.md` contains
`# タイトル\nBody <&>\n`. The commands run against a fresh database with an
isolated configuration directory.

The application output comparison replaces temporary directory paths (`$ROOT`) and ISO
millisecond timestamps (`$TIME`). Native Windows separators immediately after
`$ROOT` are normalized to the captured POSIX spelling. JSON field order,
array order, Unicode, escaping, omitted fields, spacing, newlines, application
diagnostics, and exit codes are compared literally. For legacy usage errors
marked with `$HELP`, replay checks the failure status and the presence of a
diagnostic. Parser-only probes with obsolete syntax and help output are
covered by the Cobra-focused tests in `cli_test.go`.

The replay covers document, tag, memory, comment and reply commands, version
output, invalid arguments and missing resources, repeated options, source
edits, resolved/stale comments, and Unicode text.
Historical hexadecimal, exponent, and fractional ID spellings are replayed
with the equivalent decimal IDs. CLI validation tests cover their rejection.
Startup logs and self-update output have separate tests because they require a
running server or controlled GitHub responses.

The historical instruction transcripts remain unchanged in `legacy_cli.json`;
the test harness checks that obsolete commands fail. Supported instruction
behavior is covered in `instructions_test.go`. `legacy_help.txt` records the
help used for the historical comparison.

Historical `document tag` successes are replayed as `document update --tags`
with the captured resulting tag sets; their expected output is wrapped as a
document. Removed commands assert invalid-command errors. Repeated registration
now asserts an already-registered error, including the former empty-title case.
The original captures remain unchanged.
