package http

import (
	"bytes"
	"encoding/binary"
	"encoding/xml"
	"net/http"
	"strings"
)

func (r *router) githubImage(w http.ResponseWriter, req *http.Request) {
	// Reject cross-origin browser requests before contacting GitHub with gh credentials.
	if site := req.Header.Get("Sec-Fetch-Site"); site == "cross-site" || site == "same-site" {
		textError(w, "GitHub images are available to the preview origin.", http.StatusForbidden)
		return
	}
	query := req.URL.Query()
	image, err := r.service.Session.ReadGitHubImage(req.Context(), int64(restParameters(req).DocumentID), query.Get("ref"), query.Get("src"))
	if err != nil {
		respondError(w, err)
		return
	}
	contentType := gitHubImageContentType(image)
	if contentType == "" {
		textError(w, "GitHub file is not a supported image.", http.StatusUnsupportedMediaType)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	// Keep an SVG inert even when its URL is opened as a document.
	w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:")
	_, _ = w.Write(image) // #nosec G705 -- The response has a verified image type and a sandbox policy for SVGs.
}

func gitHubImageContentType(image []byte) string {
	if isAVIF(image) {
		return "image/avif"
	}
	detected := http.DetectContentType(image)
	if strings.HasPrefix(detected, "image/") {
		return detected
	}
	if detected != "text/plain; charset=utf-8" && detected != "text/xml; charset=utf-8" {
		return ""
	}
	decoder := xml.NewDecoder(bytes.NewReader(image)) // #nosec G709 -- Only the root element is inspected, and the decoder does not resolve external entities.
	for {
		token, err := decoder.Token()
		if err != nil {
			return ""
		}
		if element, ok := token.(xml.StartElement); ok {
			if element.Name.Local == "svg" && element.Name.Space == "http://www.w3.org/2000/svg" {
				return "image/svg+xml"
			}
			return ""
		}
	}
}

func isAVIF(image []byte) bool {
	if len(image) < 16 || string(image[4:8]) != "ftyp" {
		return false
	}
	boxSize := binary.BigEndian.Uint32(image[:4])
	if boxSize < 16 || boxSize%4 != 0 || uint64(boxSize) > uint64(len(image)) {
		return false
	}
	for offset := uint32(8); offset < boxSize; offset += 4 {
		if offset == 12 {
			continue // The four bytes after the major brand are the minor version.
		}
		switch string(image[offset : offset+4]) {
		case "avif", "avis":
			return true
		}
	}
	return false
}
