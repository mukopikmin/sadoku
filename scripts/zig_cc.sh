#!/bin/sh
# make dist also compiles sadoku-tools for the host.
case "${GOOS:-linux}/${GOARCH:-}" in
  linux/arm64) exec zig cc -target aarch64-linux-musl "$@" ;;
  darwin/*)    exec zig cc -target aarch64-macos "$@" ;;
  windows/*)   exec zig cc -target x86_64-windows-gnu "$@" ;;
  *)           exec gcc "$@" ;;
esac
