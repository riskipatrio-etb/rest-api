package httpapi

import "net/http"

var docsPaths = map[string]bool{
	"/": true, "/docs": true, "/redoc": true,
	"/openapi.json": true, "/docs/oauth2-redirect": true,
}

// ponytail: docs route stub only; add swagger UI + openapi.json file when needed.
func (s *Server) protectDocs(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if docsPaths[r.URL.Path] {
			if _, ok := s.resolveUser(r.Header.Get("Authorization")); !ok {
				w.Header().Set("WWW-Authenticate", `Basic realm="ZEUS"`)
				writeError(w, http.StatusUnauthorized, "Unauthorized")
				return
			}
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte("<!doctype html><title>ZEUS docs</title>"))
			return
		}
		next.ServeHTTP(w, r)
	})
}
