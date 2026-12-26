import ast
import importlib
from pathlib import Path

import pytest
import redis

from src.api.infrastructure import redis as redis_mod

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture(autouse=True)
def _reset(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(redis_mod, "_client", None)
    monkeypatch.delenv("REDIS_URL", raising=False)
    monkeypatch.delenv("REDIS_DECODE_RESPONSES", raising=False)
    yield
    redis_mod._client = None


class FakeClient:
    def __init__(self) -> None:
        self.calls: list[tuple] = []
        self.get_value = None
        self.exists_value = 0
        self.ping_value = True
        self.closed = False
        self.raise_exc: Exception | None = None

    def _record(self, *call) -> None:
        self.calls.append(call)
        if self.raise_exc is not None:
            raise self.raise_exc

    def get(self, key):
        self._record("get", key)
        return self.get_value

    def set(self, key, value, **kwargs):
        self._record("set", key, value, kwargs)
        return True

    def delete(self, *keys):
        self._record("delete", *keys)
        return len(keys)

    def exists(self, key):
        self._record("exists", key)
        return self.exists_value

    def incr(self, key, amount=1):
        self._record("incr", key, amount)
        return amount

    def expire(self, key, seconds):
        self._record("expire", key, seconds)
        return True

    def ping(self):
        self._record("ping")
        return self.ping_value

    def close(self):
        self.closed = True


def test_config_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    assert redis_mod.get_redis_config() == redis_mod.RedisConfig(
        url="redis://localhost:6379/0", decode_responses=True
    )
    monkeypatch.setenv("REDIS_URL", "")
    monkeypatch.setenv("REDIS_DECODE_RESPONSES", "")
    assert redis_mod.get_redis_config() == redis_mod.RedisConfig(
        url="redis://localhost:6379/0", decode_responses=True
    )


def test_config_env_override(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("REDIS_URL", "rediss://u:p@h:6380/1")
    monkeypatch.setenv("REDIS_DECODE_RESPONSES", "false")
    assert redis_mod.get_redis_config() == redis_mod.RedisConfig(
        url="rediss://u:p@h:6380/1", decode_responses=False
    )
    for val in ("0", "no", "TRUE"):
        monkeypatch.setenv("REDIS_DECODE_RESPONSES", val)
        expected = val.lower() in ("1", "true", "yes")
        assert redis_mod.get_redis_config().decode_responses is expected


def test_invalid_url_raises(monkeypatch: pytest.MonkeyPatch) -> None:
    for bad in ("http://x", "localhost:6379"):
        monkeypatch.setenv("REDIS_URL", bad)
        with pytest.raises(ValueError):
            redis_mod.get_redis_config()


def test_no_connection_at_import(monkeypatch: pytest.MonkeyPatch) -> None:
    def boom(*a, **kw):
        raise AssertionError("no connection at import")

    monkeypatch.setattr(redis.Redis, "from_url", staticmethod(boom))
    importlib.reload(redis_mod)


def test_client_lazy_cached(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple] = []
    client = object()

    def factory(url, **kwargs):
        calls.append((url, kwargs))
        return client

    monkeypatch.setattr(redis.Redis, "from_url", staticmethod(factory))
    assert redis_mod.get_client() is client
    assert redis_mod.get_client() is client
    assert len(calls) == 1
    url, kwargs = calls[0]
    assert url == "redis://localhost:6379/0"
    assert kwargs == {
        "decode_responses": True,
        "socket_connect_timeout": 3,
        "socket_timeout": 3,
    }


@pytest.mark.parametrize("bad", ["", "   ", None, 123])
def test_validate_key(bad) -> None:
    with pytest.raises(ValueError):
        redis_mod._validate_key(bad)


@pytest.mark.parametrize("value", [b"x", None, "str"])
def test_get_fake(value) -> None:
    fake = FakeClient()
    fake.get_value = value
    redis_mod._client = fake
    assert redis_mod.get("k") == value
    assert fake.calls == [("get", "k")]


def test_set_fake() -> None:
    fake = FakeClient()
    redis_mod._client = fake
    assert redis_mod.set("k", "v") is True
    assert fake.calls[-1] == ("set", "k", "v", {})
    assert redis_mod.set("k", "v", ttl=10) is True
    assert fake.calls[-1] == ("set", "k", "v", {"ex": 10})
    for value in (1, 1.5, b"b"):
        assert redis_mod.set("k", value) is True


@pytest.mark.parametrize("bad_value", [None, [1], {"a": 1}])
def test_set_invalid_value(bad_value) -> None:
    redis_mod._client = FakeClient()
    with pytest.raises(ValueError):
        redis_mod.set("k", bad_value)


@pytest.mark.parametrize("bad_ttl", [0, -1, True, "10"])
def test_set_invalid_ttl(bad_ttl) -> None:
    redis_mod._client = FakeClient()
    with pytest.raises(ValueError):
        redis_mod.set("k", "v", ttl=bad_ttl)


def test_delete_fake() -> None:
    fake = FakeClient()
    redis_mod._client = fake
    assert redis_mod.delete("a") == 1
    assert fake.calls[-1] == ("delete", "a")
    assert redis_mod.delete("a", "b") == 2
    assert fake.calls[-1] == ("delete", "a", "b")
    with pytest.raises(ValueError):
        redis_mod.delete()
    with pytest.raises(ValueError):
        redis_mod.delete("a", "  ")


@pytest.mark.parametrize(("raw", "expected"), [(0, False), (1, True), (3, True)])
def test_exists_fake(raw: int, expected: bool) -> None:
    fake = FakeClient()
    fake.exists_value = raw
    redis_mod._client = fake
    assert redis_mod.exists("k") is expected
    assert fake.calls == [("exists", "k")]


def test_incr_fake() -> None:
    fake = FakeClient()
    redis_mod._client = fake
    assert redis_mod.incr("k") == 1
    assert fake.calls[-1] == ("incr", "k", 1)
    assert redis_mod.incr("k", 5) == 5
    assert fake.calls[-1] == ("incr", "k", 5)
    with pytest.raises(ValueError):
        redis_mod.incr("k", amount=True)


def test_expire_fake() -> None:
    fake = FakeClient()
    redis_mod._client = fake
    assert redis_mod.expire("k", 60) is True
    assert fake.calls == [("expire", "k", 60)]
    for bad in (0, -1, True):
        with pytest.raises(ValueError):
            redis_mod.expire("k", bad)


@pytest.mark.parametrize("op", ["get", "set", "ping"])
def test_errors_propagate(op: str) -> None:
    fake = FakeClient()
    fake.raise_exc = redis.exceptions.ConnectionError("down")
    redis_mod._client = fake
    with pytest.raises(redis.exceptions.ConnectionError):
        if op == "get":
            redis_mod.get("k")
        elif op == "set":
            redis_mod.set("k", "v")
        else:
            redis_mod.ping()


@pytest.mark.parametrize("value", [True, False])
def test_ping_true_false(value: bool) -> None:
    fake = FakeClient()
    fake.ping_value = value
    redis_mod._client = fake
    assert redis_mod.ping() is value


def test_close() -> None:
    fake = FakeClient()
    redis_mod._client = fake
    redis_mod.close()
    assert fake.closed is True
    assert redis_mod._client is None
    redis_mod.close()  # no-op

    created: list = []

    def factory(url, **kwargs):
        c = FakeClient()
        created.append(c)
        return c

    orig = redis.Redis.from_url
    redis.Redis.from_url = staticmethod(factory)
    try:
        c1 = redis_mod.get_client()
        redis_mod.close()
        c2 = redis_mod.get_client()
        assert c1 is not c2
        assert len(created) == 2
    finally:
        redis.Redis.from_url = orig


def test_ping_local_server() -> None:
    try:
        redis_mod.ping()
    except Exception as exc:
        pytest.skip(f"Redis server tidak tersedia: {exc}")
    finally:
        redis_mod.close()


def test_redis_not_imported_by_presentation() -> None:
    for path in (ROOT / "src" / "api" / "presentation").glob("*.py"):
        tree = ast.parse(path.read_text())
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert alias.name != "redis" and not alias.name.endswith(
                        "infrastructure.redis"
                    ), path
            if isinstance(node, ast.ImportFrom):
                mod = node.module or ""
                names = [a.name for a in node.names]
                assert mod != "redis" and not mod.endswith(
                    "infrastructure.redis"
                ), path
                assert not (mod.endswith("infrastructure") and "redis" in names), path
