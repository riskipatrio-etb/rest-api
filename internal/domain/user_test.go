package domain

import (
	"errors"
	"strings"
	"testing"
)

func TestNewUser(t *testing.T) {
	u, err := NewUser("id-1", " Alice ", "pw")
	if err != nil {
		t.Fatalf("valid: %v", err)
	}
	if u.ID != "id-1" || u.Username != "alice" || u.PasswordHash != "pw" {
		t.Fatalf("bad user: %+v", u)
	}

	cases := []struct {
		name, username, password string
		want                     error
	}{
		{"blank username", "   ", "pw", ErrUsernameBlank},
		{"long username", strings.Repeat("a", maxUsernameLen+1), "pw", ErrUsernameTooBig},
		{"blank password", "bob", "  ", ErrPasswordBlank},
		{"long password", "bob", strings.Repeat("p", maxPasswordLen+1), ErrPasswordTooBig},
	}
	for _, c := range cases {
		if _, err := NewUser("x", c.username, c.password); !errors.Is(err, c.want) {
			t.Errorf("%s: got %v want %v", c.name, err, c.want)
		}
	}
}
