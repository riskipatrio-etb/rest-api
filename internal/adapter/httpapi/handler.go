package httpapi

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"rest-api/internal/domain"
	"rest-api/internal/usecase"
)

type Server struct {
	items *usecase.ItemService
	auth  *usecase.AuthService
}

func NewServer(items *usecase.ItemService, auth *usecase.AuthService) *Server {
	return &Server{items: items, auth: auth}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/login", s.login)
	mux.HandleFunc("GET /api/me", s.me)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /items", s.listItems)
	mux.HandleFunc("POST /items", s.createItem)
	mux.HandleFunc("GET /items/{id}", s.getItem)
	mux.HandleFunc("PUT /items/{id}", s.updateItem)
	mux.HandleFunc("DELETE /items/{id}", s.deleteItem)
	return s.withLogging(s.protectDocs(mux))
}

type itemBody struct {
	Name        *string `json:"name"`
	Description *string `json:"description"`
}

type itemOut struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
}

func toOut(i domain.Item) itemOut {
	return itemOut{ID: i.ID, Name: i.Name, Description: i.Description}
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if json.NewDecoder(r.Body).Decode(&body) != nil {
		body.Username, body.Password = "", ""
	}
	token, ok := s.auth.Login(body.Username, body.Password)
	if !ok {
		writeError(w, http.StatusUnauthorized, "Invalid credentials")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"token": token})
}

func (s *Server) me(w http.ResponseWriter, r *http.Request) {
	user, ok := s.resolveUser(r.Header.Get("Authorization"))
	if !ok {
		writeError(w, http.StatusUnauthorized, "Unauthorized")
		return
	}
	writeJSON(w, http.StatusOK, map[string]map[string]string{"user": {"username": user}})
}

func (s *Server) resolveUser(header string) (string, bool) {
	scheme, value, _ := strings.Cut(header, " ")
	if value == "" {
		return "", false
	}
	switch scheme {
	case "Bearer":
		return s.auth.ValidateToken(value)
	case "Basic":
		raw, err := base64.StdEncoding.DecodeString(value)
		if err != nil {
			return "", false
		}
		username, password, ok := strings.Cut(string(raw), ":")
		if !ok {
			return "", false
		}
		return s.auth.Authenticate(username, password)
	}
	return "", false
}

func (s *Server) listItems(w http.ResponseWriter, _ *http.Request) {
	items := s.items.List()
	out := make([]itemOut, 0, len(items))
	for _, item := range items {
		out = append(out, toOut(item))
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) createItem(w http.ResponseWriter, r *http.Request) {
	var body itemBody
	if json.NewDecoder(r.Body).Decode(&body) != nil || body.Name == nil {
		writeError(w, http.StatusUnprocessableEntity, "invalid payload")
		return
	}
	desc := ""
	if body.Description != nil {
		desc = *body.Description
	}
	item, err := s.items.Create(*body.Name, desc)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, toOut(item))
}

func (s *Server) getItem(w http.ResponseWriter, r *http.Request) {
	item, err := s.items.Get(r.PathValue("id"))
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toOut(item))
}

func (s *Server) updateItem(w http.ResponseWriter, r *http.Request) {
	var body itemBody
	if json.NewDecoder(r.Body).Decode(&body) != nil {
		writeError(w, http.StatusUnprocessableEntity, "invalid payload")
		return
	}
	item, err := s.items.Update(r.PathValue("id"), body.Name, body.Description)
	if err != nil {
		writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toOut(item))
}

func (s *Server) deleteItem(w http.ResponseWriter, r *http.Request) {
	if err := s.items.Delete(r.PathValue("id")); err != nil {
		writeDomainError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func writeDomainError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrNotFound):
		writeError(w, http.StatusNotFound, err.Error())
	case errors.Is(err, domain.ErrNameBlank), errors.Is(err, domain.ErrNameTooBig):
		writeError(w, http.StatusUnprocessableEntity, err.Error())
	default:
		writeError(w, http.StatusInternalServerError, "internal error")
	}
}

func writeError(w http.ResponseWriter, status int, detail string) {
	writeJSON(w, status, map[string]string{"detail": detail})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
