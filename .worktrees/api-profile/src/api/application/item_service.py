from dataclasses import replace
from uuid import uuid4

from src.api.domain.item import Item, ItemRepository


class NotFoundError(Exception):
    pass


class ItemService:
    def __init__(self, repository: ItemRepository) -> None:
        self._repository = repository

    def list(self) -> list[Item]:
        return self._repository.list()

    def get(self, item_id: str) -> Item:
        item = self._repository.get(item_id)
        if item is None:
            raise NotFoundError(f"Item {item_id} not found")
        return item

    def create(self, name: str, description: str = "") -> Item:
        item = Item(id=str(uuid4()), name=name, description=description)
        return self._repository.add(item)

    def update(
        self,
        item_id: str,
        name: str | None = None,
        description: str | None = None,
    ) -> Item:
        item = self.get(item_id)
        changes: dict[str, str] = {}
        if name is not None:
            changes["name"] = name
        if description is not None:
            changes["description"] = description
        return self._repository.save(replace(item, **changes))

    def delete(self, item_id: str) -> None:
        if not self._repository.delete(item_id):
            raise NotFoundError(f"Item {item_id} not found")
