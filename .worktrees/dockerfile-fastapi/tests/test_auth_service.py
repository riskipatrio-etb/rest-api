import pytest

from src.api.application.auth_service import AuthService, TOKEN_TTL_MS
from src.api.infrastructure.memory_user_repository import InMemoryUserRepository


def test_login_valid_token_shape() -> None:
    svc = AuthService(InMemoryUserRepository())
    token = svc.login("admin", "admin123")
    assert token is not None
    assert __import__("re").match(r"^admin:\d+:[0-9a-f]{64}$", token)


@pytest.mark.parametrize(
    "username,password",
    [("admin", "wrong"), ("admin", ""), ("", "admin123"), ("nobody", "admin123")],
)
def test_login_invalid_returns_none(username: str, password: str) -> None:
    svc = AuthService(InMemoryUserRepository())
    assert svc.login(username, password) is None


def test_authenticate_case_insensitive() -> None:
    svc = AuthService(InMemoryUserRepository())
    assert svc.authenticate("ADMIN", "admin123") == "admin"
    assert svc.authenticate("admin", "wrong") is None


def test_validate_token_valid() -> None:
    svc = AuthService(InMemoryUserRepository())
    token = svc.login("admin", "admin123")
    assert svc.validate_token(token) == "admin"


def test_validate_token_rejects_tampered_malformed_future() -> None:
    svc = AuthService(InMemoryUserRepository())
    token = svc.login("admin", "admin123")
    assert svc.validate_token(token + "x") is None
    assert svc.validate_token("garbage") is None
    assert svc.validate_token("") is None
    assert svc.validate_token("admin:abc:00") is None
    username, ts, sig = token.split(":")
    future = str(10**16)
    assert svc.validate_token(f"{username}:{future}:{sig}") is None


def test_validate_token_expired() -> None:
    clock = {"now": 1_000_000}
    svc = AuthService(InMemoryUserRepository(), now_ms=lambda: clock["now"])
    token = svc.login("admin", "admin123")
    assert svc.validate_token(token) == "admin"
    clock["now"] += TOKEN_TTL_MS + 1
    assert svc.validate_token(token) is None


def test_validate_token_unknown_user() -> None:
    now = 1_000_000
    svc = AuthService(InMemoryUserRepository(), secret="s", now_ms=lambda: now)
    token = svc.login("admin", "admin123")
    assert svc.validate_token(token) == "admin"
    svc_empty = AuthService(
        InMemoryUserRepository({}), secret="s", now_ms=lambda: now
    )
    assert svc_empty.validate_token(token) is None
    assert AuthService(
        InMemoryUserRepository(), secret="other", now_ms=lambda: now
    ).validate_token(token) is None
