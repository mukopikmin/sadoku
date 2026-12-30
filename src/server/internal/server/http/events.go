package http

import (
	"encoding/json"
	"fmt"
	"net/http"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/fsnotify/fsnotify"
	"github.com/mukopikmin/sadoku/internal/server/db"
)

type watchTarget struct {
	path      string
	resources []string
	markdown  bool
	directory bool
}

// Watch parent directories, not file handles: editor saves commonly rename a
// temporary file over the original, and a deleted file can later be recreated.
func (r *router) events(w http.ResponseWriter, req *http.Request, id int64) {
	if r.options.NoSync {
		http.NotFound(w, req)
		return
	}
	updates, unsubscribe := r.service.Session.SubscribeInvalidation()
	defer unsubscribe()
	paths, err := r.service.Session.WatchPaths(req.Context(), id)
	if err != nil {
		respondError(w, err)
		return
	}
	targets := []watchTarget{}
	if id == 0 {
		targets = append(targets, watchTarget{path: paths.Comments, resources: []string{"documents"}, directory: true})
	} else {
		if paths.Markdown != "" {
			targets = append(targets, watchTarget{path: paths.Markdown, resources: []string{"document", "comments"}, markdown: true})
		}
		targets = append(targets, watchTarget{path: paths.Comments, resources: []string{"comments"}})
	}
	var events <-chan fsnotify.Event
	var watchErrors <-chan error
	if len(targets) > 0 {
		watcher, err := fsnotify.NewWatcher()
		if err != nil {
			respondError(w, err)
			return
		}
		defer func() { _ = watcher.Close() }()
		parents := map[string]bool{}
		for i := range targets {
			path, err := filepath.Abs(targets[i].path)
			if err != nil {
				respondError(w, err)
				return
			}
			targets[i].path = filepath.Clean(path)
			parent := filepath.Dir(path)
			if targets[i].directory {
				parent = targets[i].path
			}
			if !parents[parent] {
				if err = watcher.Add(parent); err != nil {
					respondError(w, err)
					return
				}
				parents[parent] = true
			}
		}
		events, watchErrors = watcher.Events, watcher.Errors
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "Streaming unavailable.", 500)
		return
	}
	if r.options.OnStreamOpen != nil {
		r.options.OnStreamOpen()
	}
	if r.options.OnStreamClose != nil {
		defer r.options.OnStreamClose()
	}
	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Connection", "keep-alive")
	w.WriteHeader(200)
	flusher.Flush()
	send := func(resources []string) error {
		body, _ := json.Marshal(map[string]any{"resources": resources})
		if _, err := fmt.Fprintf(w, "event: invalidate\ndata: %s\n\n", body); err != nil {
			return err
		}
		flusher.Flush()
		return nil
	}
	heartbeat := time.NewTicker(15 * time.Second)
	defer heartbeat.Stop()
	for {
		select {
		case <-req.Context().Done():
			return
		case _ = <-watchErrors:
			// EventSource reconnects with fresh watchers after an OS watch failure.
			return
		case event, ok := <-events:
			if !ok {
				return
			}
			for _, target := range targets {
				if target.directory {
					if event.Has(fsnotify.Create|fsnotify.Write) &&
						r.service.Session.IsCommentNotification(filepath.Base(event.Name)) {
						if err := send(target.resources); err != nil {
							return
						}
					}
					continue
				}
				same := filepath.Clean(event.Name) == target.path
				if runtime.GOOS == "windows" {
					same = strings.EqualFold(filepath.Clean(event.Name), target.path)
				}
				if !same {
					continue
				}
				if target.markdown {
					message := "Reloading preview after Markdown change: " + target.path
					if r.options.Log != nil {
						r.options.Log(message)
					} else {
						fmt.Printf("[%s] %s\n", db.Now(), message)
					}
				}
				if err := send(target.resources); err != nil {
					return
				}
			}
		case <-updates:
			if err := send([]string{"document", "comments"}); err != nil {
				return
			}
		case <-heartbeat.C:
			if _, err := fmt.Fprint(w, ": keep-alive\n\n"); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}
