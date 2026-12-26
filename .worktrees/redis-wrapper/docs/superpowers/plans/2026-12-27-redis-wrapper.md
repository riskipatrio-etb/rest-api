# Plan: Wrapper Redis

## Goal
Menyediakan satu modul `src/api/infrastructure/redis.py` sebagai satu titik akses Redis untuk backend FastAPI existing: config via env, lazy client, validasi input, error diteruskan, teruji tanpa server — mengikuti pola `storage.py` (MinIO), `mongo.py`, `search.py`.

## Architecture
- `src/api/infrastructure/redis.py` (infrastructure; boleh import `redis`; tidak diimpor `presentation`/`domain`/`application`).
- Pola identik `storage.py`: `@dataclass(frozen=True)` config, `_client` global lazy, validasi input, error diteruskan.
- Sync `redis.Redis` (cocok FastAPI sync def existing). Tanpa repository/CRUD/cache decorator; hanya operasi KV minimal.

## Tech Stack
Python 3.10+ (`.venv`), `redis>=5,<6`, pytest, FastAPI existing.

## Global Constraints
- Lazy `from redis import Redis` di dalam `get_client()`; tidak ada koneksi saat import.
- `requirements.txt` pinned range (`>=5,<6`).
- Tidak menyentuh `main.py`, `presentation/*`, `domain/*`, `application/*`, `storage.py`, `mongo.py`, `search.py`, repository in-memory.
- Error `redis.exceptions.RedisError` (`ConnectionError`, `TimeoutError`, `ResponseError`) tidak ditelan.
- Tanpa placeholder; verifikasi tiap task via `.venv/bin/pytest -q`.

## Review Focus
- `get_client()` lazy, cached; `socket_connect_timeout=3`, `socket_timeout=3`, `decode_responses` dari env.
- `get_redis_config()` fallback default saat env kosong; URL harus `redis://` atau `rediss://` → else `ValueError`.
- Validasi key: non-string/kosong/whitespace → `ValueError`.
- `set` menerima `str | int | float | bytes`; tipe lain → `ValueError`; `ttl` bila diberikan harus int non-bool `> 0` → else `ValueError`; pakai `ex=ttl` bila `ttl` ada.
- `delete(*keys)`: minimal 1 key, setiap key validasi; `exists(key) -> bool` hasil `bool(client.exists(key))`.
- `expire`/`incr`: `amount`/`seconds` int non-bool (expire > 0) → else `ValueError`.
- `close()` menutup client dan reset `_client = None` sehingga `get_client()` berikutnya membuat baru.
- Unit test tanpa server (fake/monkeypatch); integration test `ping()` skip bila server mati.

## Tujuan
Modul lain bisa akses Redis tanpa mengulang konfigurasi client. Hasil: `from src.api.infrastructure.redis import get_client, get, set, delete, exists, incr, expire, ping, close` siap dipakai tanpa mengubah fitur API yang ada.

## Lingkup
- In:
  - `requirements.txt`: tambah `redis>=5,<6`.
  - `src/api/infrastructure/redis.py`: `DEFAULT_REDIS_URL`, `RedisConfig`, `get_redis_config()`, `get_client()`, `_validate_key`, `_validate_positive_int`, `get(key)`, `set(key, value, ttl=None)`, `delete(*keys)`, `exists(key)`, `incr(key, amount=1)`, `expire(key, seconds)`, `ping()`, `close()`.
  - `tests/test_redis.py`: unit test config + lazy client + validasi + fake client; integration test `ping()` skip bila server tidak ada.
- Out:
  - Repository/cache layer, serializer JSON/pickle, pub/sub, pipeline, lock, stream, cluster/sentinel.
  - Perubahan route/API, dependency FastAPI, frontend, deployment server.

## Keputusan menunggu
- Q1 Target modul Python `src/api/infrastructure` (disetujui).
- Q2 Library: `redis-py` sync `redis.Redis` (bukan `redis.asyncio`) (disetujui).
- Q3 Operasi minimal `get/set/delete/exists/incr/expire/ping/close`, tanpa pipeline/pubsub (disetujui).
- Q4 Nama modul `redis.py` + env `REDIS_URL`, `REDIS_DECODE_RESPONSES` (disetujui).
- Q5 `ping()` return `bool` dari `client.ping()`; exception transport diteruskan (disetujui).
- Q6 `set` value hanya `str | int | float | bytes`, tanpa serialisasi JSON otomatis (disetujui).
- Q7 Default `REDIS_URL=redis://localhost:6379/0`, `REDIS_DECODE_RESPONSES=true` (disetujui).

## Task

### T1 — Tambah dependency redis
- File: `requirements.txt`.
- Interface: n/a.
- Dependency: -
- Langkah TDD:
  1. Test gagal: `.venv/bin/python -c "import redis"` → `ModuleNotFoundError`.
  2. Tambah baris `redis>=5,<6` ke `requirements.txt`.
  3. Jalankan `.venv/bin/pip install -r requirements.txt`.
  4. Jalankan `.venv/bin/python -c "import redis; print(redis.__version__)"`.
  5. Commit: `chore: add redis dependency`.
- Verifikasi: perintah langkah 4 → cetak versi `5.x`; `.venv/bin/pytest -q` → semua test existing lulus.
- Acceptance: `requirements.txt` memuat `redis>=5,<6`; `redis` importable di `.venv`.

### T2 — Implementasi `redis.py` + unit test
- File: `src/api/infrastructure/redis.py`, `tests/test_redis.py`.
- Interface:
  - `DEFAULT_REDIS_URL: str = "redis://localhost:6379/0"`
  - `@dataclass(frozen=True) class RedisConfig: url: str; decode_responses: bool`
  - `get_redis_config() -> RedisConfig` — baca `REDIS_URL`, `REDIS_DECODE_RESPONSES`; URL kosong/tidak diset → default; URL harus diawali `redis://` atau `rediss://` → else `ValueError`; `decode_responses` default `True`, nilai `1/true/yes` (case-insensitive) → `True`, lainnya `False`.
  - `get_client() -> Redis` — lazy import; cache `_client`; `Redis.from_url(cfg.url, decode_responses=cfg.decode_responses, socket_connect_timeout=3, socket_timeout=3)`.
  - `_validate_key(key: str) -> str` — non-string/kosong/whitespace → `ValueError`; return key.
  - `get(key: str) -> Any` — validasi; `client.get(key)`.
  - `set(key: str, value: str | int | float | bytes, ttl: int | None = None) -> bool` — validasi key; value tipe di luar itu → `ValueError`; `ttl` bila tidak None harus int non-bool `> 0` → else `ValueError`; `ttl` ada → `client.set(key, value, ex=ttl)`, tidak ada → `client.set(key, value)`; return hasil.
  - `delete(*keys) -> int` — minimal 1 key, tiap key divalidasi; `client.delete(*keys)`.
  - `exists(key: str) -> bool` — validasi; `bool(client.exists(key))`.
  - `incr(key: str, amount: int = 1) -> int` — validasi key; amount int non-bool → else `ValueError`; `client.incr(key, amount)`.
  - `expire(key: str, seconds: int) -> bool` — validasi key; seconds int non-bool `> 0` → else `ValueError`; `client.expire(key, seconds)`.
  - `ping() -> bool` — `get_client().ping()`; exception diteruskan.
  - `close() -> None` — jika `_client` tidak None: `_client.close()` lalu `_client = None`; jika None: no-op.
- Dependency: T1.
- Langkah TDD:
  1. Tulis `tests/test_redis.py` yang gagal karena modul belum ada:
     - autouse fixture: `monkeypatch.setattr(redis_mod, "_client", None)` dan hapus env `REDIS_URL`, `REDIS_DECODE_RESPONSES`.
     - `test_config_defaults`: `RedisConfig(url="redis://localhost:6379/0", decode_responses=True)`; env `""` juga fallback.
     - `test_config_env_override`: `REDIS_URL="rediss://u:p@h:6380/1"`, `REDIS_DECODE_RESPONSES="false"` → sesuai; varian `"0"`, `"no"`, `"TRUE"`.
     - `test_invalid_url_raises`: `"http://x"`, `"localhost:6379"` → `ValueError`.
     - `test_no_connection_at_import`: patch `redis.Redis.from_url` raise `AssertionError` → `importlib.reload(redis_mod)` sukses.
     - `test_client_lazy_cached`: patch `redis.Redis.from_url` factory pencatat; `get_client()` 2x → 1 call; kwargs `decode_responses=True`, `socket_connect_timeout=3`, `socket_timeout=3`.
     - `test_validate_key`: `""`, `"   "`, `None`, `123` → `ValueError`.
     - `test_redis.py` mengimpor via `from src.api.infrastructure import redis as redis_mod`; fake client diletakkan di `redis_mod._client`.
     - `test_get/fake`: nilai dari fake diteruskan (bytes/None/str).
     - `test_set(fake)`: `set("k", "v")` → `client.set("k","v")`; `ttl=10` → kwarg `ex=10`; return `True`; invalid: value `None`/`list`/`dict` → `ValueError`; `ttl=0`, `ttl=-1`, `ttl=True`, `ttl="10"` → `ValueError`.
     - `test_delete(fake)`: `delete("a")` → `client.delete("a")`; `delete("a","b")` → `client.delete("a","b")`; `delete()` → `ValueError`; key invalid → `ValueError`.
     - `test_exists(fake)` → `bool(client.exists("k"))` diteruskan.
     - `test_incr(fake)`: default `amount=1`; custom amount; `amount=True` → `ValueError`.
     - `test_expire(fake)`: `seconds=60` diteruskan; `seconds=0`/`-1`/`True` → `ValueError`.
     - `test_errors_propagate(fake)`: fake raise `redis.exceptions.ConnectionError` pada `get`/`set`/`ping` → exception naik.
     - `test_ping_true_false(fake)`.
     - `test_close(fake)`: `close()` memanggil `client.close()` dan `_client` jadi None; `close()` saat None tidak error; `get_client()` setelah close membuat client baru.
     - `test_redis_not_imported_by_presentation()`: scan AST `src/api/presentation/*.py` → tidak ada import `redis`/`infrastructure.redis`.
  2. Jalankan `.venv/bin/pytest -q tests/test_redis.py` → gagal `ModuleNotFoundError`.
  3. Tulis `src/api/infrastructure/redis.py` sesuai interface + docstring pemakaian singkat di atas modul seperti `storage.py`.
  4. Jalankan `.venv/bin/pytest -q tests/test_redis.py` → semua lulus.
  5. Commit: `feat: add redis wrapper`.
- Verifikasi: `.venv/bin/pytest -q tests/test_redis.py` → semua lulus tanpa server Redis berjalan.
- Acceptance:
  - Semua unit test T2 lulus tanpa koneksi network.
  - Import module tidak memanggil `Redis.from_url`.
  - Key/value/ttl/amount invalid → `ValueError`; error `redis` tidak ditelan.
  - `.venv/bin/pytest -q` tetap lulus (termasuk `test_items.py`, `test_storage.py`).

### T3 — Integration test ping + verifikasi penuh
- File: `tests/test_redis.py` (tambahan).
- Interface: n/a (pakai `redis_mod.ping()`).
- Dependency: T2.
- Langkah TDD:
  1. Tambah `test_ping_local_server()`:
     ```python
     def test_ping_local_server() -> None:
         try:
             redis_mod.ping()
         except Exception as exc:
             pytest.skip(f"Redis server tidak tersedia: {exc}")
     ```
  2. Jalankan `.venv/bin/pytest -q tests/test_redis.py::test_ping_local_server` → `SKIPPED` bila server mati, `PASSED` bila server hidup.
  3. Jalankan `.venv/bin/pytest -q` → seluruh suite lulus.
  4. Verifikasi manual `.venv/bin/python -c "from src.api.infrastructure.redis import ping; print(ping())"` → `True` bila server siap; exception bila mati (sesuai Q5).
  5. Commit: `test: add redis ping integration test`.
- Verifikasi: `.venv/bin/pytest -q` exit 0; tidak ada failure/error.
- Acceptance: test integrasi skip (bukan fail) saat server Redis mati; lulus saat server hidup; seluruh suite existing tetap hijau.

## Definisi selesai
- `redis>=5,<6` ada di `requirements.txt` dan terpasang di `.venv`.
- `src/api/infrastructure/redis.py` menyediakan seluruh interface T2.
- Unit test `tests/test_redis.py` lulus tanpa server; integration test skip/lulus sesuai ketersediaan server.
- Tidak ada perubahan pada `main.py`, repository in-memory, `storage.py`, `mongo.py`, `search.py`, `presentation`, `domain`, `application`.
- `.venv/bin/pytest -q` lulus.

## Bukti
- Output `.venv/bin/pytest -q` (unit lulus, integrasi skip/lulus).
- Output `.venv/bin/python -c "from src.api.infrastructure.redis import ping; print(ping())"`.
- `git diff --stat` hanya: `requirements.txt`, `src/api/infrastructure/redis.py`, `tests/test_redis.py`.

## Metadata
- status: todo
- project: zeus-e2e-sandbox
- owner: hercules
- ticket: -
- mulai: 2026-12-27
- target: 2026-12-27
- mr: -
