# Configuration and storage

[Back to README](../README.md)

## File locations

**Settings** controls appearance, review preferences, and directory discovery.
Sadoku stores preferences in `config.toml` and saves comments, instructions,
memories, table widths, and the saved document filter in `sadoku.sqlite3`.

| Platform | Configuration file | Database directory |
| --- | --- | --- |
| macOS | `$XDG_CONFIG_HOME/sadoku/config.toml` or `~/.config/sadoku/config.toml` | `~/Library/Application Support/sadoku/comments` |
| Linux | `$XDG_CONFIG_HOME/sadoku/config.toml` or `~/.config/sadoku/config.toml` | `$XDG_DATA_HOME/sadoku/comments` or `~/.local/share/sadoku/comments` |
| Windows | `%APPDATA%\sadoku\config.toml` | `%APPDATA%\sadoku\comments` |

Set `SADOKU_COMMENTS_DIR` to use a different database directory.

## Startup defaults

Save frequently used `sadoku start` options under `[start]`. Keep directory
discovery limits at the top level of `config.toml`, before `[start]`.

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

Explicit CLI options override configured values for that run. For example,
`sadoku start README.md --port 4500 --no-open=false` opens the browser and starts
looking for an available port at 4500. Use `--max-depth` and `--max-files` to
override directory discovery limits for one run. Run `sadoku --help` for all
startup options.

`sadoku start` validates the configuration before applying CLI overrides.
Malformed TOML, unknown `[start]` keys, and invalid values stop startup with
an error that includes the configuration file path.
