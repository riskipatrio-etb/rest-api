package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"rest-api/internal/adapter/memory"
	"rest-api/internal/usecase"
)

func newTestServer() http.Handler {
	items := usecase.NewItemService(memory.NewItemRepo())
	userRepo := memory.NewUserRepo()
	users := usecase.NewUserService(userRepo)
	auth := usecase.NewAuthService(userRepo, "")
	return NewServer(items, users, auth).Handler()
}

func do(t *testing.T, h http.Handler, method, path, body, authz string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if authz != "" {
		req.Header.Set("Authorization", authz)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestItemsCRUD(t *testing.T) {
	h := newTestServer()

	rec := do(t, h, "POST", "/items", `{"name":"Keyboard","description":"Mechanical"}`, "")
	if rec.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", rec.Code, rec.Body)
	}
	var created itemOut
	_ = json.Unmarshal(rec.Body.Bytes(), &created)
	if created.ID == "" || created.Name != "Keyboard" {
		t.Fatalf("bad item: %+v", created)
	}

	if rec := do(t, h, "POST", "/items", `{"name":"   "}`, ""); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("blank name: %d", rec.Code)
	}

	rec = do(t, h, "PUT", "/items/"+created.ID, `{"name":"New"}`, "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"description":"Mechanical"`) {
		t.Fatalf("update: %d %s", rec.Code, rec.Body)
	}

	if rec := do(t, h, "GET", "/items/"+created.ID, "", ""); rec.Code != http.StatusOK {
		t.Fatalf("get: %d", rec.Code)
	}
	if rec := do(t, h, "DELETE", "/items/"+created.ID, "", ""); rec.Code != http.StatusNoContent {
		t.Fatalf("delete: %d", rec.Code)
	}
	if rec := do(t, h, "GET", "/items/"+created.ID, "", ""); rec.Code != http.StatusNotFound {
		t.Fatalf("get deleted: %d", rec.Code)
	}
	if rec := do(t, h, "GET", "/items", "", ""); rec.Code != http.StatusOK || strings.TrimSpace(rec.Body.String()) != "[]" {
		t.Fatalf("list: %d %s", rec.Code, rec.Body)
	}
}

func TestAuth(t *testing.T) {
	h := newTestServer()

	rec := do(t, h, "POST", "/api/login", `{"username":"admin","password":"wrong"}`, "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("invalid login: %d", rec.Code)
	}

	rec = do(t, h, "POST", "/api/login", `{"username":"admin","password":"admin123"}`, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("login: %d", rec.Code)
	}
	var login struct{ Token string }
	_ = json.Unmarshal(rec.Body.Bytes(), &login)
	if login.Token == "" {
		t.Fatal("empty token")
	}

	if rec := do(t, h, "GET", "/api/me", "", ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("me no auth: %d", rec.Code)
	}
	rec = do(t, h, "GET", "/api/me", "", "Bearer "+login.Token)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"username":"admin"`) {
		t.Fatalf("me bearer: %d %s", rec.Code, rec.Body)
	}
	rec = do(t, h, "GET", "/api/me", "", "Basic YWRtaW46YWRtaW4xMjM=")
	if rec.Code != http.StatusOK {
		t.Fatalf("me basic: %d", rec.Code)
	}
}

func TestUsersCRUD(t *testing.T) {
	h := newTestServer()

	rec := do(t, h, "POST", "/users", `{"username":" Budi ","password":"rahasia"}`, "")
	if rec.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", rec.Code, rec.Body)
	}
	if strings.Contains(rec.Body.String(), "password") || !strings.Contains(rec.Body.String(), `"username":"budi"`) {
		t.Fatalf("create body: %s", rec.Body)
	}
	var created userOut
	_ = json.Unmarshal(rec.Body.Bytes(), &created)
	if created.ID == "" {
		t.Fatal("empty id")
	}

	if rec := do(t, h, "POST", "/api/login", `{"username":"budi","password":"rahasia"}`, ""); rec.Code != http.StatusOK {
		t.Fatalf("login new user: %d", rec.Code)
	}
	if rec := do(t, h, "POST", "/users", `{"username":"BUDI","password":"x"}`, ""); rec.Code != http.StatusConflict {
		t.Fatalf("duplicate: %d", rec.Code)
	}
	if rec := do(t, h, "POST", "/users", `not-json`, ""); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("malformed: %d", rec.Code)
	}
	if rec := do(t, h, "POST", "/users", `{"username":"  ","password":"x"}`, ""); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("blank username: %d", rec.Code)
	}
	if rec := do(t, h, "POST", "/users", `{"username":"x","password":" "}`, ""); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("blank password: %d", rec.Code)
	}

	rec = do(t, h, "GET", "/users", "", "")
	if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), "password") || !strings.Contains(rec.Body.String(), `"username":"admin"`) {
		t.Fatalf("list: %d %s", rec.Code, rec.Body)
	}
	if rec := do(t, h, "GET", "/users/BOB", "", ""); rec.Code != http.StatusNotFound {
		t.Fatalf("get missing: %d", rec.Code)
	}
	if rec := do(t, h, "GET", "/users/budi", "", ""); rec.Code != http.StatusOK {
		t.Fatalf("get: %d", rec.Code)
	}

	if rec := do(t, h, "PUT", "/users/budi", `{}`, ""); rec.Code != http.StatusOK {
		t.Fatalf("put empty: %d", rec.Code)
	}
	if rec := do(t, h, "PUT", "/users/budi", `{"username":"other","password":"baru"}`, ""); rec.Code != http.StatusOK {
		t.Fatalf("put: %d %s", rec.Code, rec.Body)
	}
	if rec := do(t, h, "POST", "/api/login", `{"username":"budi","password":"rahasia"}`, ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("old password login: %d", rec.Code)
	}
	if rec := do(t, h, "POST", "/api/login", `{"username":"budi","password":"baru"}`, ""); rec.Code != http.StatusOK {
		t.Fatalf("new password login: %d", rec.Code)
	}
	if rec := do(t, h, "GET", "/users/budi", "", ""); rec.Code != http.StatusOK {
		t.Fatalf("username changed: %d %s", rec.Code, rec.Body)
	}
	if rec := do(t, h, "PUT", "/users/budi", `{"password":"  "}`, ""); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("put blank: %d", rec.Code)
	}
	if rec := do(t, h, "PUT", "/users/budi", `not-json`, ""); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("put malformed: %d", rec.Code)
	}
	if rec := do(t, h, "PUT", "/users/nobody", `{}`, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("put missing: %d", rec.Code)
	}

	if rec := do(t, h, "DELETE", "/users/budi", "", ""); rec.Code != http.StatusNoContent {
		t.Fatalf("delete: %d", rec.Code)
	}
	if rec := do(t, h, "DELETE", "/users/budi", "", ""); rec.Code != http.StatusNotFound {
		t.Fatalf("delete again: %d", rec.Code)
	}
}
