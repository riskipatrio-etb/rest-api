package usecase

import (
	"strings"

	"rest-api/internal/domain"
)

type UserService struct {
	repo domain.UserRepository
}

func NewUserService(repo domain.UserRepository) *UserService {
	return &UserService{repo: repo}
}

func userKey(username string) string {
	return strings.ToLower(strings.TrimSpace(username))
}

func (s *UserService) List() []domain.User { return s.repo.List() }

func (s *UserService) Get(username string) (domain.User, error) {
	u, ok := s.repo.Get(userKey(username))
	if !ok {
		return domain.User{}, domain.ErrNotFound
	}
	return u, nil
}

func (s *UserService) Create(username, password string) (domain.User, error) {
	u, err := domain.NewUser(newID(), username, password)
	if err != nil {
		return domain.User{}, err
	}
	if _, exists := s.repo.Get(u.Username); exists {
		return domain.User{}, domain.ErrUserExists
	}
	// ponytail: check-then-save not atomic across goroutines; add unique DB constraint when persistent.
	return s.repo.Save(u), nil
}

func (s *UserService) Update(username string, password *string) (domain.User, error) {
	u, err := s.Get(username)
	if err != nil {
		return domain.User{}, err
	}
	if password != nil {
		updated, err := domain.NewUser(u.ID, u.Username, *password)
		if err != nil {
			return domain.User{}, err
		}
		u = updated
	}
	return s.repo.Save(u), nil
}

func (s *UserService) Delete(username string) error {
	if !s.repo.Delete(userKey(username)) {
		return domain.ErrNotFound
	}
	return nil
}
