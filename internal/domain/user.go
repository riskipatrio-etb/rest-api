package domain

type User struct {
	Username string
	// ponytail: plaintext hash compare in memory repo; upgrade to argon2/bcrypt when user store is persistent.
	PasswordHash string
}

type UserRepository interface {
	Get(username string) (User, bool)
}
