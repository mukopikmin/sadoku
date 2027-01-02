# Configuration and storage

[Back to README](../README.md)

## File locations

**Settings** controls appearance, review preferences, and directory discovery.
Sadoku stores preferences in `config.toml` and saves comments, instructions,
memories, and table widths in `sadoku.sqlite3`.

| Platform | Configuration file | Database directory |
| --- | --- | --- |
| macOS | `$XDG_CONFIG_HOME/sadoku/config.toml` or `~/.config/sadoku/config.toml` | `~/Library/Application Support/sadoku/comments` |
| Linux | `$XDG_CONFIG_HOME/sadoku/config.toml` or `~/.config/sadoku/config.toml` | `$XDG_DATA_HOME/sadoku/comments` or `~/.local/share/sadoku/comments` |
| Windows | `%APPDATA%\sadoku\config.toml` | `%APPDATA%\sadoku\comments` |

Resolution order:

- **Configuration file (`config.toml`)**:
  1. `%APPDATA%\sadoku\config.toml` on Windows when `APPDATA` is set
  2. `$XDG_CONFIG_HOME/sadoku/config.toml` when `XDG_CONFIG_HOME` is set
  3. `$HOME/.config/sadoku/config.toml` when `HOME` is set
  4. If none of the above is set, no configuration path can be resolved and
     saving settings from the UI returns an error.
- **Database directory (`sadoku.sqlite3`)**:
  1. `SADOKU_COMMENTS_DIR`
  2. [PR preview image default](pr-preview.md#runtime-and-sample-data) when running in that image
  3. `commentsDirectory` in `config.toml` when set to a non-empty string
  4. `MDVIEW_COMMENTS_DIR` (legacy compatibility)
  5. Platform default from the table above (`~/Library/Application Support/sadoku/comments`
     on macOS when `HOME` is set, `%APPDATA%\sadoku\comments` on Windows when
     `APPDATA` is set, or `$XDG_DATA_HOME/sadoku/comments` when set)
  6. `<working directory>/.sadoku/comments` when `HOME` is unset and none of
     the above applies
  7. `$HOME/.local/share/sadoku/comments`

When saving preferences from the UI, Sadoku writes `config.toml` atomically with
file mode `0600`.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `SADOKU_COMMENTS_DIR` | Override the database directory (highest priority). |
| `MDVIEW_COMMENTS_DIR` | Legacy fallback for the database directory, checked after `commentsDirectory`. |
| `XDG_CONFIG_HOME` / `XDG_DATA_HOME` / `APPDATA` / `HOME` | Used to resolve default `config.toml` and database directory paths as described above. |
| `BROWSER` | Override the command used to open the preview URL automatically. |

## Top-level settings

Place all top-level keys before `[start]` (or any other TOML table header).
Keys managed by the UI are shown with their **Settings** labels.

| Key | Type | Default | Constraints | UI label / CLI override | Behavior |
| --- | --- | --- | --- | --- | --- |
| `theme_mode` | string | `""` (UI uses OS preference) | `"dark"` or `"light"` (required when saving via API) | **Theme** (`Light` / `Dark`) | Color theme. When unset, the UI follows `prefers-color-scheme: dark`. |
| `code_wrap_mode` | string | `""` (UI uses `"scroll"`) | `"scroll"` or `"wrap"` (required when saving via API) | **Wrap code blocks** | Wrap long lines in code blocks instead of scrolling horizontally. |
| `font_scale` | number | `1` | Finite number from `0.75` to `1.5` | **Text size** | Preview text scale. The UI stepper uses `0.75`, `0.8`, `0.9`, `1`, `1.1`, `1.2`, `1.3`, `1.4`, and `1.5`. |
| `wide_layout` | boolean | `false` | Boolean | **Wide layout** | Use the full available window width throughout the preview. See the [review guide](review.md#markdown-review-features). |
| `wide_tables` | boolean | `false` | Boolean | **Wide tables** | Let standalone tables extend past the text column when `wide_layout` is `false` and comments are shown inline. Disabled in the UI while `wide_layout` is `true`. |
| `inline_comments` | boolean | `false` | Boolean | **Inline comments** | Always show comments below the text instead of in the side margin. |
| `show_html_comments` | boolean | `true` | Boolean | **Show HTML comments** | Display HTML comments contained in Markdown documents. |
| `show_highlight_boundaries` | boolean | `false` | Boolean | **Show highlight boundaries** | Outline all highlight regions to inspect their spacing. |
| `directory_max_depth` | integer | `2` | Non-negative integer (`>= 0`, `< math.MaxInt`; integral TOML floats such as `2.0` are accepted) | **Maximum depth** / `--max-depth` | Maximum directory depth to scan (`0` scans only the root). Symbolic links are not traversed. |
| `directory_max_files` | integer | `20` | Positive integer (`>= 1`, `< math.MaxInt`; integral TOML floats such as `20.0` are accepted) | **Maximum files** / `--max-files` | Maximum number of Markdown files to load in directory previews and GitHub PR previews. |
| `excluded_directories` | string[] | `[".git", "node_modules"]` | Unique directory names; empty array allowed. Values cannot be empty, `.`, `..`, or contain `/` or `\` | **Excluded directories** | Directory names skipped at every scan depth using case-sensitive exact matching. |
| `markdown_extensions` | string[] | `[".md", ".markdown"]` | Non-empty array. Each item must start with `.`, be at least 2 characters long, contain no `.`, `/`, or `\` after the leading dot, and be unique ignoring case | **Markdown extensions** | File extensions matched case-insensitively for directory scans, GitHub PR previews, and creating new files in a directory preview. |
| `commentsDirectory` | string | Platform default | String (empty string is ignored as unset) | Not editable in the UI | Override the `sadoku.sqlite3` directory. Uses camelCase unlike the other keys and is preserved when saving from the UI. |

## Startup defaults

Save frequently used `sadoku start` options under `[start]`. Keep top-level
keys (including directory discovery limits) before `[start]`.

```toml
directory_max_depth = 2
directory_max_files = 20

[start]
host = "127.0.0.1"
port = 4000    # default is 3334
no_open = true # default is false
keep_alive = false
no_sync = false
trust_forwarded_prefix = false
```

| Key | Type | Default | Constraints | CLI override | Behavior |
| --- | --- | --- | --- | --- | --- |
| `start.host` | string | `"127.0.0.1"` | Non-empty string (whitespace-only rejected) | `--host` | Host interface to bind the preview server to. |
| `start.port` | integer | `3334` | TOML integer from `1` to `65535` (floats are rejected) | `--port`, `-p` | Starting port for the preview server. If in use, Sadoku tries subsequent ports up to `65535`. |
| `start.no_open` | boolean | `false` | Boolean | `--no-open` | Do not open the preview URL in a browser automatically. |
| `start.keep_alive` | boolean | `false` | Boolean | `--keep-alive` | Keep the server running after the browser tab closes. |
| `start.no_sync` | boolean | `false` | Boolean | `--no-sync` | Disable automatic external updates and keep running until Ctrl+C. Manual reloads and comment saving still work. |
| `start.trust_forwarded_prefix` | boolean | `false` | Boolean | `--trust-forwarded-prefix` | Accept `X-Forwarded-Prefix` from a trusted reverse proxy. |

Explicit CLI options override configured values for that run. For example,
`sadoku start README.md --port 4500 --no-open=false` opens the browser and starts
looking for an available port at 4500. Use `--max-depth` and `--max-files` to
override directory discovery limits for one run. Run `sadoku --help` or
`sadoku start --help` for all startup options.

## Validation and unknown keys

- `sadoku start` validates `config.toml` strictly before applying CLI
  overrides. Malformed TOML, unknown `[start]` keys, and invalid values for
  known top-level or `[start]` keys (including non-string `commentsDirectory`)
  stop startup with an error that includes the configuration file path.
- Unknown top-level keys are accepted and preserved when saving settings from
  the UI.
- Outside `sadoku start` (for example, when reading settings through the API),
  malformed TOML falls back to default values, while invalid values for known
  keys still return an error. Saving from the UI refuses to overwrite malformed
  TOML so you can repair the file manually.
