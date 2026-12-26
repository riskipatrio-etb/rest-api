package memory

import (
	"sync"

	"rest-api/internal/domain"
)

type ItemRepo struct {
	mu    sync.RWMutex
	items map[string]domain.Item
}

func NewItemRepo() *ItemRepo { return &ItemRepo{items: map[string]domain.Item{}} }

func (r *ItemRepo) Add(item domain.Item) domain.Item {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.items[item.ID] = item
	return item
}

func (r *ItemRepo) Get(id string) (domain.Item, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	item, ok := r.items[id]
	return item, ok
}

func (r *ItemRepo) List() []domain.Item {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]domain.Item, 0, len(r.items))
	for _, item := range r.items {
		out = append(out, item)
	}
	return out
}

func (r *ItemRepo) Save(item domain.Item) domain.Item {
	return r.Add(item)
}

func (r *ItemRepo) Delete(id string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.items[id]; !ok {
		return false
	}
	delete(r.items, id)
	return true
}

type UserRepo struct {
	users map[string]domain.User
}

func NewUserRepo() *UserRepo {
	return &UserRepo{users: map[string]domain.User{
		"admin": {Username: "admin", PasswordHash: "admin123"},
	}}
}

func (r *UserRepo) Get(username string) (domain.User, bool) {
	u, ok := r.users[username]
	return u, ok
}
