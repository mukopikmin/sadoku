#!/bin/sh
# make dist also compiles sadoku-tools for the Linux host.
case "${GOOS:-linux}" in
  darwin)  exec zig cc -target aarch64-macos "$@" ;;
  windows) exec zig cc -target x86_64-windows-gnu "$@" ;;
  *)       exec gcc "$@" ;;
esac
