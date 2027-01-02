package server

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"syscall"
	"time"

	"github.com/mukopikmin/sadoku/internal/server/cli"
	"github.com/mukopikmin/sadoku/internal/server/config"
	"github.com/mukopikmin/sadoku/internal/server/db"
	httpadapter "github.com/mukopikmin/sadoku/internal/server/http"
	"github.com/mukopikmin/sadoku/internal/server/http/api"
	"github.com/mukopikmin/sadoku/internal/server/query"
	"github.com/mukopikmin/sadoku/internal/server/repository"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func Run(ctx context.Context, args []string, out io.Writer) error {
	return cli.Execute(ctx, args, out, func(ctx context.Context, options cli.StartOptions, settings config.Settings) error {
		return startWithSettings(ctx, options, out, settings)
	})
}

func Start(ctx context.Context, options cli.StartOptions, out io.Writer) error {
	settings, _, err := config.Read()
	if err != nil {
		return err
	}
	return startWithSettings(ctx, options, out, settings)
}

func startWithSettings(ctx context.Context, options cli.StartOptions, out io.Writer, settings config.Settings) error {
	_, source, _ := usecase.Source(options.Source)
	if options.MaxDepth != nil {
		settings.MaxDepth = *options.MaxDepth
	}
	if options.MaxFiles != nil {
		settings.MaxFiles = *options.MaxFiles
	}
	directory := options.CommentsDirectory
	if directory == "" {
		var err error
		directory, err = config.CommentsDirectory()
		if err != nil {
			return err
		}
	}
	path := filepath.Join(directory, "sadoku.sqlite3")
	database, err := db.OpenContext(ctx, path)
	if err != nil {
		return err
	}
	defer func() { _ = database.Close() }()
	repo := &repository.Repository{DB: database, Path: path}
	s, err := usecase.NewSession(ctx, options.Source, usecase.SessionRepositories{
		Documents:            repo,
		Revisions:            repo,
		Comments:             repo,
		CommentNotifications: repo,
		TableLayouts:         repo,
		Tags:                 repo,
	}, settings)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return fmt.Errorf("Markdown file or directory not found: %s", source)
		}
		return err
	}
	service := &api.Service{
		Session:            s,
		Tags:               usecase.NewTags(repo),
		Instructions:       usecase.NewDocumentInstructions(repo),
		Memories:           usecase.NewMemories(repo),
		GlobalInstructions: usecase.NewGlobalInstructions(repo),
		Queries:            query.New(database),
	}
	return startSession(ctx, options, out, service, settings)
}

func startSession(ctx context.Context, options cli.StartOptions, out io.Writer, service *api.Service, settings config.Settings) error {
	s := service.Session
	_, source, _ := usecase.Source(options.Source)
	if s.GitHub != nil {
		source = s.GitHub.URL
	}
	log := func(message string) { _, _ = fmt.Fprintf(out, "[%s] %s\n", db.Now(), message) }

	if !s.CanCreate {
		for _, doc := range s.Documents {
			path := source
			if s.GitHub != nil {
				path = s.Sources[doc.ID]
			}
			suffix := ""
			if doc.Deleted {
				suffix = " (saved snapshot)"
			}
			log(fmt.Sprintf("Registered document: id=%d path=%s%s", doc.ID, path, suffix))
		}
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	var mu sync.Mutex
	streams := 0
	var timer *time.Timer
	handler, err := httpadapter.New(service, httpadapter.Options{NoSync: options.NoSync, TrustForwardedPrefix: options.TrustForwardedPrefix, Log: log, OnStreamOpen: func() {
		mu.Lock()
		defer mu.Unlock()
		streams++
		if timer != nil {
			timer.Stop()
			timer = nil
		}
	}, OnStreamClose: func() {
		mu.Lock()
		defer mu.Unlock()
		streams--
		if streams == 0 && !options.KeepAlive && !options.NoSync {
			timer = time.AfterFunc(3*time.Second, func() {
				mu.Lock()
				defer mu.Unlock()
				if streams == 0 {
					log("Stopping preview server after browser tab closed: " + source)
					cancel()
				}
			})
		}
	}})
	if err != nil {
		return err
	}
	var listener net.Listener
	for port := options.Port; port <= 65535; port++ {
		listener, err = (&net.ListenConfig{}).Listen(ctx, "tcp", net.JoinHostPort(options.Host, fmt.Sprint(port)))
		if err == nil {
			break
		}
		// Windows returns WSAEADDRINUSE, not syscall's synthetic EADDRINUSE.
		inUse := errors.Is(err, syscall.EADDRINUSE) || (runtime.GOOS == "windows" && errors.Is(err, syscall.Errno(10048)))
		if port == 0 || port == 65535 || !inUse {
			return err
		}
	}
	if err != nil {
		return err
	}
	defer func() { _ = listener.Close() }()
	pathname := "/"
	if !s.CanCreate && s.GitHub == nil && len(s.Documents) > 0 {
		pathname = fmt.Sprintf("/documents/%d", s.Documents[0].ID)
	}
	previewURL := "http://" + listener.Addr().String() + pathname
	if options.NoSync {
		log("Automatic sync disabled. Refresh manually; press Ctrl+C to stop.")
	}
	log("Serving " + source)
	log("Preview: " + previewURL)

	server := &http.Server{Handler: handler, ReadHeaderTimeout: 10 * time.Second, BaseContext: func(net.Listener) context.Context { return ctx }}
	var tasks sync.WaitGroup
	tasks.Add(2)
	go func() { defer tasks.Done(); s.Prepare(ctx, settings) }()
	go func() {
		defer tasks.Done()
		s.Monitor(ctx, settings, func(err error) {
			fmt.Fprintf(os.Stderr, "[%s] Failed to check GitHub pull request for updates: %s\n", db.Now(), err)
		})
	}()
	defer func() { cancel(); tasks.Wait() }()

	if options.Open {
		go func() {
			if browserErr := cli.OpenBrowser(ctx, previewURL); browserErr != nil {
				fmt.Fprintf(os.Stderr, "[%s] Failed to open browser automatically: %s\n", db.Now(), browserErr)
			}
		}()
	}
	done := make(chan struct{})
	shutdownDone := make(chan struct{})
	go func() {
		defer close(shutdownDone)
		select {
		case <-ctx.Done():
			shutdownCtx, stop := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
			defer stop()
			_ = server.Shutdown(shutdownCtx)
		case <-done:
		}
	}()
	err = server.Serve(listener)
	close(done)
	cancel()
	<-shutdownDone
	mu.Lock()
	if timer != nil {
		timer.Stop()
	}
	mu.Unlock()
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}
