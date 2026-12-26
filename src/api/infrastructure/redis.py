"""Wrapper Redis tipis: config env, lazy client, operasi KV minimal.

Pemakaian:
    from src.api.infrastructure.redis import set as rset, get, ping
    rset("key", "value", ttl=60)
    get("key")
    ping()
"""

import os
from dataclasses import dataclass

DEFAULT_REDIS_URL = "redis://localhost:6379/0"

_client = None


@dataclass(frozen=True)
class RedisConfig:
    url: str
    decode_responses: bool


def get_redis_config() -> RedisConfig:
    url = (os.getenv("REDIS_URL") or DEFAULT_REDIS_URL).strip()
    if not url.startswith(("redis://", "rediss://")):
        raise ValueError("REDIS_URL harus diawali redis:// atau rediss://")
    raw = (os.getenv("REDIS_DECODE_RESPONSES") or "").strip() or "true"
    return RedisConfig(url=url, decode_responses=raw.lower() in ("1", "true", "yes"))


def get_client():
    global _client
    if _client is None:
        from redis import Redis

        cfg = get_redis_config()
        _client = Redis.from_url(
            cfg.url,
            decode_responses=cfg.decode_responses,
            socket_connect_timeout=3,
            socket_timeout=3,
        )
    return _client


def _validate_key(key) -> str:
    if not isinstance(key, str) or not key.strip():
        raise ValueError("Key harus string non-kosong")
    return key


def _validate_positive_int(value, name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ValueError(f"{name} harus int > 0")
    return value


def get(key: str):
    return get_client().get(_validate_key(key))


def set(key: str, value, ttl: int | None = None) -> bool:
    _validate_key(key)
    if not isinstance(value, (str, int, float, bytes)):
        raise ValueError("Value harus str/int/float/bytes")
    if ttl is None:
        return get_client().set(key, value)
    _validate_positive_int(ttl, "ttl")
    return get_client().set(key, value, ex=ttl)


def delete(*keys) -> int:
    if not keys:
        raise ValueError("delete butuh minimal 1 key")
    for key in keys:
        _validate_key(key)
    return get_client().delete(*keys)


def exists(key: str) -> bool:
    return bool(get_client().exists(_validate_key(key)))


def incr(key: str, amount: int = 1) -> int:
    _validate_key(key)
    if isinstance(amount, bool) or not isinstance(amount, int):
        raise ValueError("amount harus int")
    return get_client().incr(key, amount)


def expire(key: str, seconds: int) -> bool:
    _validate_key(key)
    _validate_positive_int(seconds, "seconds")
    return get_client().expire(key, seconds)


def ping() -> bool:
    return get_client().ping()


def close() -> None:
    global _client
    if _client is not None:
        _client.close()
        _client = None
