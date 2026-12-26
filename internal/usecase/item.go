package usecase

import (
	"crypto/rand"
	"encoding/hex"

	"rest-api/internal/domain"
)

type ItemService struct {
	repo domain.ItemRepository
}

func NewItemService(repo domain.ItemRepository) *ItemService {
	return &ItemService{repo: repo}
}

func (s *ItemService) List() []domain.Item { return s.repo.List() }

func (s *ItemService) Get(id string) (domain.Item, error) {
	item, ok := s.repo.Get(id)
	if !ok {
		return domain.Item{}, domain.ErrNotFound
	}
	return item, nil
}

func (s *ItemService) Create(name, description string) (domain.Item, error) {
	item, err := domain.NewItem(newID(), name, description)
	if err != nil {
		return domain.Item{}, err
	}
	return s.repo.Add(item), nil
}

func (s *ItemService) Update(id string, name, description *string) (domain.Item, error) {
	item, err := s.Get(id)
	if err != nil {
		return domain.Item{}, err
	}
	if name != nil {
		updated, err := domain.NewItem(id, *name, item.Description)
		if err != nil {
			return domain.Item{}, err
		}
		item = updated
	}
	if description != nil {
		item.Description = *description
	}
	return s.repo.Save(item), nil
}

func (s *ItemService) Delete(id string) error {
	if !s.repo.Delete(id) {
		return domain.ErrNotFound
	}
	return nil
}

func newID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
