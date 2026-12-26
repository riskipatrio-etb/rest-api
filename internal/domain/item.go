package domain

import (
	"errors"
	"strings"
)

var (
	ErrNotFound   = errors.New("not found")
	ErrNameBlank  = errors.New("name must not be blank")
	ErrNameTooBig = errors.New("name too long")
)

const maxNameLen = 200

type Item struct {
	ID          string
	Name        string
	Description string
}

func NewItem(id, name, description string) (Item, error) {
	if strings.TrimSpace(name) == "" {
		return Item{}, ErrNameBlank
	}
	if len(name) > maxNameLen {
		return Item{}, ErrNameTooBig
	}
	return Item{ID: id, Name: name, Description: description}, nil
}

type ItemRepository interface {
	Add(Item) Item
	Get(id string) (Item, bool)
	List() []Item
	Save(Item) Item
	Delete(id string) bool
}
