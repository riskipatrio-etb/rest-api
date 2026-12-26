package memory

import (
	"sync"
	"testing"

	"rest-api/internal/domain"
)

func TestUserRepoCRUD(t *testing.T) {
	r := NewUserRepo()

	admin, ok := r.Get("ADMIN")
	if !ok || admin.Username != "admin" || admin.PasswordHash != "admin123" {
		t.Fatalf("seed admin: %+v %v", admin, ok)
	}

	saved := r.Save(domain.User{Username: " Alice ", PasswordHash: "pw"})
	if saved.Username != "alice" {
		t.Fatalf("save normalize: %q", saved.Username)
	}
	got, ok := r.Get("ALICE")
	if !ok || got.Username != "alice" || got.PasswordHash != "pw" {
		t.Fatalf("get: %+v %v", got, ok)
	}

	list := r.List()
	if len(list) != 2 {
		t.Fatalf("list: %+v", list)
	}
	list[0].Username = "mutated"
	if again, _ := r.Get("admin"); again.Username != "admin" {
		t.Fatalf("list aliased map: %+v", again)
	}

	if !r.Delete("ALICE") {
		t.Fatal("delete alice failed")
	}
	if _, ok := r.Get("alice"); ok {
		t.Fatal("alice still present")
	}
	if r.Delete("alice") {
		t.Fatal("delete missing returned true")
	}
}

func TestUserRepoConcurrent(t *testing.T) {
	r := NewUserRepo()
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			u := r.Save(domain.User{Username: "Bob", PasswordHash: "p"})
			_, _ = r.Get(u.Username)
			_ = r.List()
			r.Delete(u.Username)
		}(i)
	}
	wg.Wait()
}
