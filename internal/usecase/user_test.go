package usecase_test

import (
	"errors"
	"testing"

	"rest-api/internal/adapter/memory"
	"rest-api/internal/domain"
	"rest-api/internal/usecase"
)

func TestUserServiceCRUD(t *testing.T) {
	repo := memory.NewUserRepo()
	svc := usecase.NewUserService(repo)

	u, err := svc.Create(" Bob ", "secret")
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if u.ID == "" || u.Username != "bob" {
		t.Fatalf("bad user: %+v", u)
	}
	if _, err := svc.Create("BOB", "x"); !errors.Is(err, domain.ErrUserExists) {
		t.Fatalf("duplicate: %v", err)
	}
	if _, err := svc.Create("   ", "x"); !errors.Is(err, domain.ErrUsernameBlank) {
		t.Fatalf("invalid: %v", err)
	}

	if list := svc.List(); len(list) != 2 {
		t.Fatalf("list: %+v", list)
	}
	got, err := svc.Get("BOB")
	if err != nil || got.PasswordHash != "secret" {
		t.Fatalf("get: %+v %v", got, err)
	}
	if _, err := svc.Get("nobody"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("get missing: %v", err)
	}

	if _, err := svc.Update("bob", nil); err != nil {
		t.Fatalf("update nil: %v", err)
	}
	if got, _ := svc.Get("bob"); got.PasswordHash != "secret" {
		t.Fatalf("nil password changed: %+v", got)
	}
	newPw := "newpass"
	if _, err := svc.Update("bob", &newPw); err != nil {
		t.Fatalf("update pw: %v", err)
	}
	if got, _ := svc.Get("bob"); got.PasswordHash != "newpass" || got.Username != "bob" {
		t.Fatalf("after update: %+v", got)
	}
	if _, err := svc.Update("nobody", &newPw); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("update missing: %v", err)
	}

	if err := svc.Delete("BOB"); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if err := svc.Delete("bob"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("delete missing: %v", err)
	}
}
