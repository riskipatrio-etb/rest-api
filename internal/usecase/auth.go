package usecase

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"time"

	"rest-api/internal/domain"
)

const tokenTTL = 24 * time.Hour

type AuthService struct {
	users  domain.UserRepository
	secret []byte
	now    func() time.Time
}

func NewAuthService(users domain.UserRepository, secret string) *AuthService {
	if secret == "" {
		b := make([]byte, 32)
		_, _ = rand.Read(b)
		secret = hex.EncodeToString(b)
	}
	return &AuthService{users: users, secret: []byte(secret), now: time.Now}
}

func (a *AuthService) Authenticate(username, password string) (string, bool) {
	if username == "" || password == "" {
		return "", false
	}
	key := strings.ToLower(username)
	u, ok := a.users.Get(key)
	if !ok || u.PasswordHash != password {
		return "", false
	}
	return key, true
}

func (a *AuthService) Login(username, password string) (string, bool) {
	key, ok := a.Authenticate(username, password)
	if !ok {
		return "", false
	}
	ts := strconv.FormatInt(a.now().UnixMilli(), 10)
	payload := key + ":" + ts
	return payload + ":" + a.sign(payload), true
}

func (a *AuthService) ValidateToken(token string) (string, bool) {
	parts := strings.Split(token, ":")
	if len(parts) != 3 || parts[0] == "" {
		return "", false
	}
	username, ts, sig := parts[0], parts[1], parts[2]
	if len(sig) != 64 || !isDigits(ts) {
		return "", false
	}
	expected := a.sign(username + ":" + ts)
	if !hmac.Equal([]byte(sig), []byte(expected)) {
		return "", false
	}
	ms, err := strconv.ParseInt(ts, 10, 64)
	if err != nil {
		return "", false
	}
	issued := time.UnixMilli(ms)
	now := a.now()
	if issued.After(now) || now.Sub(issued) > tokenTTL {
		return "", false
	}
	key := strings.ToLower(username)
	if _, ok := a.users.Get(key); !ok {
		return "", false
	}
	return key, true
}

func (a *AuthService) sign(payload string) string {
	m := hmac.New(sha256.New, a.secret)
	m.Write([]byte(payload))
	return hex.EncodeToString(m.Sum(nil))
}

func isDigits(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}
