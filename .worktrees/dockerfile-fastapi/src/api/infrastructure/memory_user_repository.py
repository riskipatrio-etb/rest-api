from src.api.domain.user import User

ADMIN_PASSWORD_HASH = (
    "7ac9f5261264c71a1052736efb8a37d4:5d2428319706bd53a09ece7c2fd7edec87cf52a14924d189ea03274e9bc12e94e1f8bc48bf440c528c1c06ed7767420e043c81b06d9e7f10d17f8a2e719b2274"
)


class InMemoryUserRepository:
    def __init__(self, users: dict[str, User] | None = None) -> None:
        self._users = (
            dict(users)
            if users is not None
            else {"admin": User("admin", ADMIN_PASSWORD_HASH)}
        )

    def get(self, username: str) -> User | None:
        return self._users.get(username.lower())
