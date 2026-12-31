# CLI and coding agents

[Back to README](../README.md)

## Shell completion

On Linux and macOS, the release installer, `make install`, and `sadoku update`
register Tab completion for commands, options, and local source paths through
the shell's existing completion setup. Your shell startup files stay untouched.

- Bash loads the registered completion when `bash-completion` 2 is active.
- Zsh loads the registered completion after `compinit` when its function path
  contains a directory that was writable during installation.

If you upgraded from a version released before shell completion, run
`sadoku update` once more with the new binary to register completion. For a
binary extracted directly from a release archive, run `sadoku completion install`.

## CLI commands

You can also manage comments from the terminal:

```sh
sadoku comment add --source README.md --ensure-document --start-line 10 --body "Check this line."
sadoku comment list --source README.md
sadoku comment resolve <comment-id> --source README.md
```

Create and register a file in an existing directory (`--title` is optional):

```sh
sadoku document add docs/notes.md --create --title "Notes"
```

`--create` creates an empty file and fails if the file already exists. Missing
extensions default to `.md`. `--title` sets the display title when creating a
file or registering an existing one. `document add` rejects already registered
documents. Use `document update` to change their attributes.

Manage tags independently of documents:

```sh
sadoku tag add --name "Needs review"
sadoku tag list
sadoku tag delete <tag-id>
```

Tags are shared across documents and have unique names. New tags are unattached;
deleting a tag removes its associations without deleting documents. Colors are
read-only through the CLI.

Set a registered document's title and complete tag collection:

```sh
sadoku document update 1 --title "Review notes" --tags 3,5
sadoku document update 1 --tags ""
sadoku document update 1 --title ""
sadoku document inspect 1
sadoku document list
```

Omitted attributes keep their values. Pass an empty title to clear the display
title or `--tags ""` to clear tag associations. `--tags` replaces the collection
with up to 20 distinct existing tag IDs. Title and tag changes are saved
atomically, and tag definitions are retained. Repeated IDs count once.

`document add` also accepts `--tags`. Tag creation and listing, plus document
update, listing, and inspection return JSON, including associated tags where applicable.

Use `sadoku --help` to list commands and `sadoku <command> <subcommand> --help`
for the accepted arguments and options. Put command-specific options after
the command. Use `--flag=false` to turn off a boolean option. A string value
starting with a dash must use the attached form, for example
`--content=--help`. Use decimal integers for Sadoku record IDs, line numbers,
and sync generations.

Instructions provide guidance for agents. Memories provide document-specific
background context and are added and updated through the CLI.

Global instructions apply to all documents sharing the same `sadoku.sqlite3`,
including local files, URLs, and GitHub PR files. Manage them under
**Global instructions** in the application header, or through the CLI without
registering a document:

```sh
sadoku instruction get --global
sadoku instruction set --global --content "Keep explanations concise."
sadoku instruction set --global --content ""
sadoku instruction set --source document.md --content "Use concrete examples."
```

Choose exactly one of `--global`, `--document <id>`, or `--source <file.md|url>`.
Each scope stores one instruction text. `get` returns `{ "content": "..." }`,
with an empty string when unset. `set` replaces the text and returns the same
shape; `--content ""` clears it. Missing or whitespace-only content is invalid.
Memories hold multiple entries of document-specific background.

Agents retrieve both instruction scopes and document memories before working.
Current user requests and applicable project instructions take precedence over
Sadoku instructions; document instructions override conflicting global guidance.
Memories provide background to verify against current evidence and do not
override instructions. Empty values are valid, but retrieval failures must be
resolved before proceeding. Sadoku does not inject this context into unrelated
agent sessions.

## Document sync records

Use `sadoku sync list` to see verified sync results. Filter by source document
or destination URL to find a record and its current generation.

```sh
sadoku sync list --document 1
sadoku sync list --url 'https://docs.example.org/document/123'
```

A destination is identified by its stable HTTP or HTTPS document URL. Use the
canonical URL returned by the connector when available. Omitting `--document`
shows whether that URL belongs to another source. The result is a JSON array.

Records live in the same `sadoku.sqlite3` as registered documents. After a
connector verifies the live result, `sadoku sync add --url` saves the first
record and `sadoku sync update` saves later verified fingerprints. The record's
`id` and `generation` identify it for updates and deletes. See
`sadoku sync <subcommand> --help` for command arguments.

Upgrading from identifier-based sync clears the old sync records. To resume
sync for an existing destination, verify the document URL and body with the
connector and record the verified result with `sync add`. On a repeat sync,
use the URL of the created document. A parent URL selects where to create a
new document.

## Agent skills

For compatible coding agents, install the skills with
[Agent Package Manager](https://github.com/microsoft/apm). The initialization
and review-related skills require `sadoku` on `PATH`.

| Workflow | Skill | Behavior |
| --- | --- | --- |
| Initialize a document | `sadoku-init` | Establish the filename and title, create and register the document, and save writing guidance and optional memories before drafting. |
| AI reviews and comments | `sadoku-review` | Read an existing document and post AI-authored findings without editing the body. |
| AI acts on human comments | `sadoku-address-comments` | Apply human feedback, including human replies to AI findings, and reply for human confirmation. |
| Carry recurring feedback forward | `sadoku-refine-instructions` | Review existing comment threads and turn durable preferences into shared Sadoku instructions. |
| Copy or sync to an external document | `sadoku-document-sync` | Copy local Markdown to a destination, sync it one way, or check it for edits. |

```sh
apm install mukopikmin/sadoku --skill sadoku-init
apm install mukopikmin/sadoku --skill sadoku-review
apm install mukopikmin/sadoku --skill sadoku-address-comments
apm install mukopikmin/sadoku --skill sadoku-refine-instructions
apm install mukopikmin/sadoku --skill sadoku-document-sync
```

Review findings and comment-response threads remain open for human confirmation.
The comment-response skill also checks for useful document memories after work.

When using `sadoku-refine-instructions`, specify relevant documents or supply
example comment threads. Ask for a proposal to preview the edits, or ask to
update global instructions to save supported changes. Existing comments and
replies are enough to start. Include decision notes if already available.

Document transfer uses a connector or API that can access the intended
destination and perform the requested write. Verified sync also requires reading
back the managed body, a registered source document, and a Sadoku binary with
the URL-based `sadoku sync` commands. Provide the local Markdown path and the
destination document or its parent for creation. Service guides explain
conversions and connector-specific behavior where available, including for
Notion. Use `sadoku sync list` to inspect saved destinations and the last
verified sync.
