from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class Item:
    id: str
    name: str
    description: str = ""

    def __post_init__(self) -> None:
        if not self.name.strip():
            raise ValueError("name must not be blank")


class ItemRepository(Protocol):
    def add(self, item: Item) -> Item: ...

    def get(self, item_id: str) -> Item | None: ...

    def list(self) -> list[Item]: ...

    def save(self, item: Item) -> Item: ...

    def delete(self, item_id: str) -> bool: ...
