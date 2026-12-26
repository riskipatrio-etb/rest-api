import hashlib
import hmac
import re
import secrets
import time
from typing import Callable

from src.api.domain.user import UserRepository

TOKEN_TTL_MS = 24 * 60 * 60 * 1000


class AuthService:
    def __init__(
        self,
        users: UserRepository,
        secret: str | None = None,
        now_ms: Callable[[], int] = lambda: int(time.time() * 1000),
    ) -> None:
        # ponytail: secret acak per proses; set AUTH_SECRET agar token lintas restart.
        self._users = users
        self._secret = secret or secrets.token_hex(32)
        self._now_ms = now_ms

    def authenticate(self, username: str, password: str) -> str | None:
        if not username or not password:
            return None
        key = username.lower()
        user = self._users.get(key)
        if user is None:
            return None
        return key if _verify_password(password, user.password_hash) else None

    def login(self, username: str, password: str) -> str | None:
        key = self.authenticate(username, password)
        if key is None:
            return None
        ts = self._now_ms()
        payload = f"{key}:{ts}"
        return f"{payload}:{self._sign(payload)}"

    def validate_token(self, token: str) -> str | None:
        if not token or not isinstance(token, str):
            return None
        parts = token.split(":")
        if len(parts) != 3:
            return None
        username, ts, sig = parts
        if not username or not re.fullmatch(r"\d+", ts) or not re.fullmatch(r"[0-9a-f]{64}", sig):
            return None
        expected = self._sign(f"{username}:{ts}")
        if not hmac.compare_digest(sig, expected):
            return None
        timestamp = int(ts)
        now = self._now_ms()
        if timestamp > now or now - timestamp > TOKEN_TTL_MS:
            return None
        key = username.lower()
        return key if self._users.get(key) is not None else None

    def _sign(self, payload: str) -> str:
        return hmac.new(self._secret.encode(), payload.encode(), hashlib.sha256).hexdigest()


def _verify_password(password: str, stored: str) -> bool:
    parts = stored.split(":", 1)
    if len(parts) != 2 or not parts[0] or not parts[1]:
        return False
    salt, digest = parts
    try:
        expected = bytes.fromhex(digest)
    except ValueError:
        return False
    actual = hashlib.scrypt(
        password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=64
    )
    return hmac.compare_digest(actual, expected)
