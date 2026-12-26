package domain

import (
	"errors"
	"strings"
)

var (
	ErrUserExists     = errors.New("user already exists")
	ErrUsernameBlank  = errors.New("username must not be blank")
	ErrUsernameTooBig = errors.New("username too long")
	ErrPasswordBlank  = errors.New("password must not be blank")
	ErrPasswordTooBig = errors.New("password too long")
)

const (
	maxUsernameLen = 100
	maxPasswordLen = 200
)

type User struct {
	ID       string
	Username string
	// ponytail: plaintext hash compare in memory repo; upgrade to argon2/bcrypt when user store is persistent.
	PasswordHash string
}

func NewUser(id, username, password string) (User, error) {
	lower := strings.ToLower(strings.TrimSpace(username))
	if lower == "" {
		return User{}, ErrUsernameBlank
	}
	if len(lower) > maxUsernameLen {
		return User{}, ErrUsernameTooBig
	}
	if strings.TrimSpace(password) == "" {
		return User{}, ErrPasswordBlank
	}
	if len(password) > maxPasswordLen {
		return User{}, ErrPasswordTooBig
	}
	return User{ID: id, Username: lower, PasswordHash: password}, nil
}

type UserRepository interface {
	Get(username string) (User, bool)
	List() []User
	Save(User) User
	Delete(username string) bool
}
