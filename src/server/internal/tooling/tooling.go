// Package tooling implements build and notice tools. Run commands from the repository root.
package tooling

import (
	"bytes"
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
)

type target struct{ ID, OS, Arch string }

var hostTarget = target{OS: runtime.GOOS, Arch: runtime.GOARCH}
var targets = []target{
	{"darwin-arm64", "darwin", "arm64"},
	{"linux-arm64", "linux", "arm64"},
	{"linux-x64", "linux", "amd64"},
	{"windows-x64", "windows", "amd64"},
}
var binaryVersionPattern = regexp.MustCompile(`^[0-9A-Za-z.+-]+$`)

func Run(args []string) error {
	if len(args) == 0 {
		return errors.New("expected build, install, dist, or notices")
	}
	flags := flag.NewFlagSet(args[0], flag.ContinueOnError)
	version := flags.String("version", "", "binary or release version")
	output := flags.String("output", "", "output path")
	binaryVersion := flags.String("binary-version", "", "override binary version in an archive")
	var selected stringList
	flags.Var(&selected, "target", "target (repeatable for dist)")
	if err := flags.Parse(args[1:]); err != nil {
		return err
	}
	if flags.NArg() != 0 {
		return fmt.Errorf("unexpected arguments: %v", flags.Args())
	}
	switch args[0] {
	case "build", "install":
		if *version == "" {
			*version = "0.0.0-dev"
		}
		if len(selected) > 1 {
			return errors.New("build and install accept one target")
		}
		t := hostTarget
		if len(selected) == 1 {
			v, err := findTarget(selected[0])
			if err != nil {
				return err
			}
			t = v
		}
		if args[0] == "install" {
			if len(selected) != 0 {
				return errors.New("install builds for the current host; omit --target")
			}
			return install(*version)
		}
		if *output == "" {
			*output = "sadoku"
			if t.OS == "windows" {
				*output += ".exe"
			}
		}
		return build(*version, *output, t)
	case "dist":
		return dist(*version, *binaryVersion, selected)
	case "notices":
		if *output == "" {
			*output = "THIRD_PARTY_NOTICES.md"
		}
		return generateNotices(*output, hostTarget)
	default:
		return fmt.Errorf("unknown command: %s", args[0])
	}
}

type stringList []string

func (s *stringList) String() string     { return strings.Join(*s, ",") }
func (s *stringList) Set(v string) error { *s = append(*s, v); return nil }
func findTarget(id string) (target, error) {
	for _, t := range targets {
		if t.ID == id {
			return t, nil
		}
	}
	return target{}, fmt.Errorf("unknown target: %s", id)
}

// Use the same build constraints to compile the binary and enumerate its licenses.
func (t target) goCommand(subcommand string, flags ...string) *exec.Cmd {
	args := []string{"-C", "src/server", subcommand, "-tags", "netgo,osusergo,sqlite_omit_load_extension"}
	args = append(args, flags...)
	cmd := exec.CommandContext(context.Background(), "go", append(args, "./cmd/sadoku")...)
	cmd.Env = append(os.Environ(), "CGO_ENABLED=1", "GOOS="+t.OS, "GOARCH="+t.Arch)
	return cmd
}

func build(version, output string, t target) error {
	if !binaryVersionPattern.MatchString(version) {
		return fmt.Errorf("invalid binary version: %s", version)
	}
	if (t.OS != hostTarget.OS || t.Arch != hostTarget.Arch) && os.Getenv("CC") == "" {
		return fmt.Errorf("CGO cross-compilation for %s/%s requires a target C compiler; set CC or build on the target platform", t.OS, t.Arch)
	}
	linkFlags := "-s -w -X github.com/mukopikmin/sadoku/internal/server/cli.Version=" + version
	// Zig's macOS cross-linker lacks the Apple framework and libresolv stubs.
	if runtime.GOOS == "linux" && t.OS == "darwin" {
		linkFlags += " -linkmode=internal"
	}
	if t.OS == "linux" {
		linkFlags += " -extldflags=-static"
	}
	absoluteOutput, err := filepath.Abs(output)
	if err != nil {
		return err
	}
	cmd := t.goCommand("build", "-trimpath", "-ldflags", linkFlags, "-o", absoluteOutput)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd.Run()
}
func install(version string) error {
	if runtime.GOOS != "darwin" && runtime.GOOS != "linux" {
		return errors.New("source install supports only macOS and Linux")
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	dir := filepath.Join(home, ".local", "bin")
	if err := installInto(dir, version, func(version, output string) error { return build(version, output, hostTarget) }); err != nil {
		return err
	}
	completion := execute(filepath.Join(dir, "sadoku"), "completion", "install")
	if completion.Stdout != "" {
		fmt.Println(completion.Stdout)
	}
	if !completion.Success {
		fmt.Fprintln(os.Stderr, "Could not install shell completion:", completion.Stderr)
	}
	return nil
}

func installInto(dir, version string, compile func(string, string) error) error {
	if err := os.MkdirAll(dir, 0755); err != nil { // #nosec G301 -- This directory contains distributable binaries or test fixtures, not private application data.
		return err
	}
	temp, err := os.CreateTemp(dir, ".sadoku-*")
	if err != nil {
		return err
	}
	name := temp.Name()
	_ = temp.Close()
	defer func() { _ = os.Remove(name) }()
	if err = compile(version, name); err != nil {
		return err
	}
	if err = os.Chmod(name, 0755); err != nil { // #nosec G302 -- The artifact must remain executable or readable for installation/distribution; it contains no secrets.
		return err
	}
	path := filepath.Join(dir, "sadoku")
	if err = os.Rename(name, path); err != nil {
		return err
	}
	fmt.Println("Installed sadoku to", path)
	return nil
}
func atomicWrite(path string, data []byte, mode os.FileMode) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".sadoku-*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(f.Name()) }()
	if _, err = f.Write(data); err != nil {
		_ = f.Close()
		return err
	}
	if err = f.Chmod(mode); err != nil {
		_ = f.Close()
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	return os.Rename(f.Name(), path)
}

type commandResult struct {
	Success        bool
	Stdout, Stderr string
}

func execute(name string, args ...string) commandResult {
	return capture(exec.CommandContext(context.Background(), name, args...))
}

func capture(cmd *exec.Cmd) commandResult {
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	if err != nil && stderr.Len() == 0 {
		stderr.WriteString(err.Error())
	}
	return commandResult{err == nil, strings.TrimSpace(stdout.String()), strings.TrimSpace(stderr.String())}
}
func required(r commandResult, description string) (string, error) {
	if !r.Success {
		return "", fmt.Errorf("%s: %s", description, r.Stderr)
	}
	return r.Stdout, nil
}
