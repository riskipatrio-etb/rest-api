from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class User:
    username: str
    password_hash: str


class UserRepository(Protocol):
    def get(self, username: str) -> User | None: ...
