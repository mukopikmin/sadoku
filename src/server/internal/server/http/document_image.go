package http

import (
	"errors"
	"io"
	"net/http"
	"strings"
)

func (r *router) documentImage(w http.ResponseWriter, req *http.Request) {
	notFound := func() { textError(w, "Image not found.", http.StatusNotFound) }
	file, err := r.service.Session.OpenDocumentImage(int64(restParameters(req).DocumentID), req.URL.Query().Get("path"))
	if err != nil {
		notFound()
		return
	}
	defer func() { _ = file.Close() }()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		notFound()
		return
	}
	var header [512]byte
	n, err := file.ReadAt(header[:], 0)
	if err != nil && !errors.Is(err, io.EOF) {
		notFound()
		return
	}
	contentType := http.DetectContentType(header[:n])
	if !strings.HasPrefix(contentType, "image/") {
		notFound()
		return
	}

	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	http.ServeContent(imageResponseWriter{w}, req, info.Name(), info.ModTime(), file)
}

type imageResponseWriter struct{ http.ResponseWriter }

func (w imageResponseWriter) WriteHeader(status int) {
	// ServeContent strips Cache-Control on errors, including invalid ranges.
	w.Header().Set("Cache-Control", "no-store")
	w.ResponseWriter.WriteHeader(status)
}
