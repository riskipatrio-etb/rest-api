# Desain: Wrapper Redis

## Tujuan
Satu titik akses Redis untuk modul infrastructure (`src/api`) agar modul lain bisa akses cache/queue/health check tanpa menduplikasi konfigurasi client, mengikuti pola wrapper yang sudah ada (`storage.py` MinIO, `mongo.py` MongoDB, `search.py` OpenSearch): config via env, lazy client, error diteruskan, mudah diuji tanpa server.

Belum ada kode Redis di repo. Permintaan "bikin wrapper untuk redis" belum menentukan target modul, library, dan cakupan operasi.

## Lingkup
- In (usulan): `src/api/infrastructure/redis.py` — config env (`REDIS_URL` default `redis://localhost:6379/0`, `REDIS_DECODE_RESPONSES` default `true`), lazy client (`get_client`), operasi inti `get`, `set` (dengan `ttl` opsional), `delete`, `exists`, `incr`, `expire`, `ping`, `close`; dependency `redis` di `requirements.txt`; test pytest unit dengan fake/monkeypatch (tanpa server) + test integrasi `skip` bila Redis tidak tersedia.
- Out: repository/`Item` ke Redis, perubahan API/route existing, pub/sub, streams, pipeline/transaction, cluster/sentinel, pool tuning lanjutan, rate limiter, deployment/Redis server, frontend.

## Pendekatan
A. **`redis-py` + wrapper tipis lazy (rekomendasi)**: standar de-facto Python, sinkron, cocok dengan route FastAPI sinkron yang ada. Konsisten pola wrapper sebelumnya (config dataclass, `_client` lazy global, validasi input, error diteruskan). Paling sedikit kode.
B. `redis.asyncio`: butuh route async dan menambah kompleksitas di codebase sinkron → tidak YAGNI.
C. `fakeredis` untuk test: dependency baru; fake/monkeypatch seperti `tests/test_storage.py` sudah cukup.
D. Klien HTTP/raw socket sendiri: boilerplate RESP/protokol, tidak perlu → ditolak.

## Desain (A)
- `src/api/infrastructure/redis.py`:
  - `@dataclass(frozen=True) RedisConfig(url: str, decode_responses: bool)` + `get_redis_config()` dari env (`REDIS_URL`, `REDIS_DECODE_RESPONSES` boolean `1/true/yes`).
  - `get_client()`: lazy `from redis import Redis`; cache `_client` global, buat `Redis.from_url(cfg.url, decode_responses=cfg.decode_responses, socket_connect_timeout=..., socket_timeout=...)` agar gagal cepat; reset di test.
  - `_validate_key(key)` / `_validate_ttl(ttl)`: key non-empty string → else `ValueError`; ttl harus int positif (bukan `bool`) bila diberikan.
  - `get(key) -> str | bytes | None`.
  - `set(key, value, ttl: int | None = None) -> bool`: bila `ttl` ada pakai `ex=ttl`, jika tidak `client.set(key, value)`.
  - `delete(*keys) -> int`: minimal 1 key valid.
  - `exists(key) -> bool`.
  - `incr(key, amount: int = 1) -> int`.
  - `expire(key, ttl: int) -> bool`.
  - `ping() -> bool`: `client.ping()`.
  - `close() -> None`: tutup client, reset `_client = None`.
  - Tidak ada koneksi saat import (lazy), sehingga import/test tanpa Redis tetap jalan.
- Docstring pemakaian singkat di atas modul seperti `storage.py`.
- Tidak ada enkripsi/serialisasi JSON otomatis; pemanggil yang menangani. Tambahkan helper JSON hanya bila diminta.

## Penanganan Error
- Env tidak ada → pakai default local; `REDIS_URL` bukan string/kosong atau skema tidak `redis://`/`rediss://` → `ValueError`.
- Key kosong/bukan string, TTL `<= 0`/bukan int → `ValueError`.
- Error koneksi/operasi `redis` (`ConnectionError`, `TimeoutError`, `ResponseError`) dibiarkan naik, tidak ditelan. `ping()`: **terbuka** — rekomendasi biarkan exception naik agar konsisten dengan wrapper lain; alternatif return `False`.
- `get` key tidak ada → `None` (semantik native Redis); `delete` key tidak ada → `0`.

## Cara Test
- `tests/test_redis.py` (pytest, tanpa server): config default/override env, lazy import/client, validasi key/ttl (`""`, `"   "`, `None`, `0`, `-1`, `True`, `"10"`), fake client untuk `get/set/delete/exists/incr/expire/ping/close`, propagasi error koneksi, autouse fixture reset `_client` dan env `REDIS_*`.
- Test integrasi opsional `ping()` di-`pytest.skip` bila Redis/`REDIS_URL` tidak tersedia (pola `test_storage.py`).
- Verifikasi: `.venv/bin/pytest -q`.

## Asumsi
- Target wrapper Python FastAPI (`src/api/infrastructure`), konsisten wrapper MinIO/MongoDB/OpenSearch.
- Redis local standar `localhost:6379`, tanpa auth default; bisa override via `REDIS_URL`.
- Tidak butuh async client karena route FastAPI existing sinkron.

## Pertanyaan Terbuka
1. Target modul: Python FastAPI (`src/api/infrastructure`) atau Node.js backend? (rekomendasi: Python, konsisten wrapper MinIO/MongoDB/OpenSearch)
2. Cakupan operasi: minimal `get/set/delete/exists/incr/expire/ping/close`, atau perlu `publish/subscribe`, `lpush/rpop`, `hget/hset`, JSON helper, `pipeline`? (rekomendasi: minimal, tambah sesuai keadaan nyata)
3. `decode_responses`: default `true` (string) atau `false` (bytes, native redis-py)? (rekomendasi: `true` agar pemakaian mudah)
4. Nama modul/file: `redis.py` dengan env `REDIS_*` — sesuai? (rekomendasi: ya)
5. `ping()` return `False` saat gagal atau biarkan exception naik? (rekomendasi: exception naik)
6. Default URL `redis://localhost:6379/0`? (rekomendasi: ya, override via env)
