# Plan: Wrapper MongoDB

## Goal
Menyediakan satu modul `src/api/infrastructure/mongo.py` sebagai satu titik akses MongoDB untuk backend FastAPI existing, terkonfigurasi via env, lazy (tanpa koneksi saat import), dan teruji tanpa server MongoDB.

## Architecture
- `src/api/infrastructure/mongo.py` (lapisan infrastructure, boleh import `pymongo`; tidak diimpor `presentation`/`domain`/`application`).
- Pola identik `storage.py`: `@dataclass(frozen=True)` config, `_client` global lazy, validasi input, error `pymongo` diteruskan.
- Tidak ada repository/CRUD/ORM; hanya akses client/database/collection + `ping()`.

## Tech Stack
Python 3.10+ (`.venv`), `pymongo>=4.6,<5`, pytest, FastAPI existing.

## Global Constraints
- Tidak ada koneksi global saat import modul (lazy `from pymongo import MongoClient` di dalam `get_client()`).
- `requirements.txt` tetap pinned range (`>=4.6,<5`).
- Tidak menyentuh `InMemoryItemRepository`, `main.py`, `presentation/*`, `domain/*`, `application/*`, `storage.py`.
- `test_items.py` (framework isolation + presentation isolation) harus tetap lulus.
- Error `pymongo` (`ServerSelectionTimeoutError`, dll) tidak ditelan; `ping()` membiarkan exception naik (sesuai keputusan approval).
- Tanpa placeholder; verifikasi tiap task via `.venv/bin/pytest -q`.

## Review Focus
- `get_client()` lazy: import modul tidak memanggil `MongoClient`; instance di-cache; `serverSelectionTimeoutMS` default kecil (mis. 3000) agar gagal cepat.
- `get_mongo_config()` fallback default saat env kosong/tidak diset; `db_name` kosong → fallback default.
- Validasi nama collection: non-string/kosong/whitespace → `ValueError`.
- Test unit tidak bergantung MongoDB nyata (fake/monkeypatch); test integrasi `ping()` skip bila MongoDB tidak tersedia.

## Tujuan
Modul lain (infrastructure) bisa akses MongoDB tanpa mengulang konfigurasi client, mengikuti pola wrapper MinIO. Hasil: `from src.api.infrastructure.mongo import get_client, get_database, get_collection, ping` siap dipakai tanpa mengubah fitur API yang ada.

## Lingkup
- In:
  - `requirements.txt`: tambah `pymongo>=4.6,<5`.
  - `src/api/infrastructure/mongo.py`: `DEFAULT_MONGODB_URI`, `DEFAULT_MONGODB_DB`, `MongoConfig`, `get_mongo_config()`, `get_client()`, `get_database()`, `get_collection(name)`, `ping()`.
  - `tests/test_mongo.py`: unit test config + lazy client + validasi + fake client; integration test `ping()` skip bila MongoDB tidak ada.
- Out:
  - Migrasi/repository `Item` ke MongoDB, perubahan route/API, skema/indeks domain.
  - Auth MongoDB (SRV/Atlas), transaction, replica set, connection pool, deployment/Mongo server.
  - Helper CRUD (`find/insert/update/delete`) dan wrapper `mongomock`.

## Keputusan menunggu
- Q1 Target modul: Python `src/api/infrastructure` (disetujui).
- Q2 Operasi minimal: `get_client/get_database/get_collection/ping` saja, tanpa helper CRUD (disetujui).
- Q3 Default: `MONGODB_URI=mongodb://localhost:27017`, `MONGODB_DB=zeus` (disetujui).
- Q4 `ping()`: exception `pymongo` dibiarkan naik, tidak diubah ke `False` (disetujui).
- Q5 Data `Item` existing tidak dipindah ke MongoDB (disetujui, YAGNI).

## Task

### T1 — Tambah dependency pymongo
- File: `requirements.txt`.
- Interface: n/a.
- Dependency: -
- Langkah TDD:
  1. Test gagal: jalankan `.venv/bin/python -c "import pymongo"` → `ModuleNotFoundError`.
  2. Tambah baris `pymongo>=4.6,<5` ke `requirements.txt`.
  3. Jalankan `.venv/bin/pip install -r requirements.txt`.
  4. Jalankan `.venv/bin/python -c "import pymongo; print(pymongo.version)"`.
  5. Commit: `chore: add pymongo dependency`.
- Verifikasi: perintah langkah 4 → cetak versi `4.x` tanpa error; `.venv/bin/pytest -q` → semua test existing lulus.
- Acceptance: `requirements.txt` memuat `pymongo>=4.6,<5`; `pymongo` importable di `.venv`.

### T2 — Implementasi `mongo.py` + unit test
- File: `src/api/infrastructure/mongo.py`, `tests/test_mongo.py`.
- Interface:
  - `DEFAULT_MONGODB_URI: str = "mongodb://localhost:27017"`
  - `DEFAULT_MONGODB_DB: str = "zeus"`
  - `@dataclass(frozen=True) class MongoConfig: uri: str; db_name: str`
  - `get_mongo_config() -> MongoConfig` — `uri = os.getenv("MONGODB_URI") or DEFAULT_MONGODB_URI`, `db_name = os.getenv("MONGODB_DB") or DEFAULT_MONGODB_DB`; jika `uri`/`db_name` kosong setelah strip → `ValueError`.
  - `get_client() -> MongoClient` — lazy `from pymongo import MongoClient`; cache global `_client`; `MongoClient(cfg.uri, serverSelectionTimeoutMS=3000)`.
  - `get_database() -> Database` — `get_client()[get_mongo_config().db_name]`.
  - `get_collection(name: str) -> Collection` — validasi `isinstance(name, str)` dan `name.strip()` non-kosong → else `ValueError`; kembalikan `get_database()[name]`.
  - `ping() -> bool` — `get_client().admin.command("ping")`; return `True`; exception `pymongo.errors.PyMongoError` diteruskan.
- Dependency: T1.
- Langkah TDD:
  1. Tulis `tests/test_mongo.py` unit test yang gagal karena modul belum ada:
     - `autouse` fixture reset `mongo._client = None` sebelum/sesudah test.
     - `test_default_config(monkeypatch)`: hapus `MONGODB_URI` & `MONGODB_DB` → `MongoConfig(uri="mongodb://localhost:27017", db_name="zeus")`; env `""` juga fallback.
     - `test_env_override(monkeypatch)`: set `MONGODB_URI=mongodb://u:p@localhost:27018` dan `MONGODB_DB=testdb` → `get_mongo_config()` sesuai.
     - `test_blank_db_name_raises(monkeypatch)`: `MONGODB_DB="   "` → `pytest.raises(ValueError)`.
     - `test_no_connection_at_import()`: `importlib.reload(mongo)` dengan `pymongo.MongoClient` dipatch raise `AssertionError("MongoClient dipanggil saat import")` → reload sukses.
     - `test_get_client_lazy_and_cached(monkeypatch)`: patch `pymongo.MongoClient` dengan factory pencatat args; `mongo.get_client()` dua kali → factory dipanggil sekali, arg pertama `uri`, kwarg `serverSelectionTimeoutMS=3000`.
     - `test_get_database_uses_config(monkeypatch)`: set `mongo._client` = `FakeClient` yang `__getitem__` mengembalikan diri & mencatat key; `get_database()` → key `"zeus"` tercatat.
     - `test_get_collection_valid(monkeypatch)`: `get_collection("items")` → key database `"zeus"` lalu `"items"` tercatat.
     - `test_get_collection_invalid(monkeypatch)`: `""`, `"   "`, `None`, `123` → `pytest.raises(ValueError)` tanpa memanggil client.
     - `test_ping_true(monkeypatch)`: fake client dengan `admin.command` mencatat `"ping"` → `ping() is True`.
     - `test_ping_error_propagates(monkeypatch)`: fake `admin.command` raise `pymongo.errors.ConnectionFailure("down")` → `pytest.raises(pymongo.errors.ConnectionFailure)`.
     - `test_mongo_not_imported_by_presentation()`: scan AST `src/api/presentation/*.py` (pola `test_items.py`) → tidak ada import `mongo`.
  2. Jalankan `.venv/bin/pytest -q tests/test_mongo.py` → gagal `ModuleNotFoundError`.
  3. Tulis `src/api/infrastructure/mongo.py` sesuai interface di atas + docstring pemakaian singkat di atas modul seperti `storage.py`.
  4. Jalankan `.venv/bin/pytest -q tests/test_mongo.py` → semua lulus.
  5. Commit: `feat: add mongodb wrapper`.
- Verifikasi: `.venv/bin/pytest -q tests/test_mongo.py` → semua lulus tanpa MongoDB berjalan.
- Acceptance:
  - Semua unit test T2 lulus tanpa server MongoDB (tanpa koneksi network).
  - Import module tidak memanggil `MongoClient`.
  - Nama collection invalid selalu `ValueError`; error `pymongo` tidak ditelan.
  - `.venv/bin/pytest -q` tetap lulus (termasuk `test_items.py` dan `test_storage.py`).

### T3 — Integration test ping + verifikasi penuh
- File: `tests/test_mongo.py` (tambahan).
- Interface: n/a (pakai `mongo.ping()`).
- Dependency: T2.
- Langkah TDD:
  1. Tambah `test_ping_local_mongodb()`:
     ```python
     def test_ping_local_mongodb() -> None:
         try:
             assert mongo.ping() is True
         except pymongo.errors.PyMongoError:
             pytest.skip("MongoDB local tidak tersedia")
     ```
  2. Jalankan `.venv/bin/pytest -q tests/test_mongo.py::test_ping_local_mongodb` → `SKIPPED` (Mongo mati) atau `PASSED` (Mongo hidup), keduanya hasil valid.
  3. Jalankan `.venv/bin/pytest -q` → seluruh suite lulus (1 skipped bila Mongo mati).
  4. Jalankan verifikasi manual `.venv/bin/python -c "from src.api.infrastructure.mongo import ping; print(ping())"` → `True` bila MongoDB local siap; exception bila mati (sesuai keputusan Q4).
  5. Commit: `test: add mongodb ping integration test`.
- Verifikasi: `.venv/bin/pytest -q` exit 0; tidak ada failure/error.
- Acceptance: test integrasi skip (bukan fail) saat MongoDB mati; lulus saat MongoDB hidup; seluruh suite existing tetap hijau.

## Definisi selesai
- `pymongo>=4.6,<5` ada di `requirements.txt` dan terpasang di `.venv`.
- `src/api/infrastructure/mongo.py` menyediakan `DEFAULT_MONGODB_URI`, `DEFAULT_MONGODB_DB`, `MongoConfig`, `get_mongo_config()`, `get_client()`, `get_database()`, `get_collection()`, `ping()` sesuai interface.
- Unit test `tests/test_mongo.py` lulus tanpa MongoDB; integration test skip/lulus sesuai ketersediaan MongoDB.
- Tidak ada perubahan pada `main.py`, repository in-memory, `storage.py`, `presentation`, `domain`, `application`.
- `.venv/bin/pytest -q` lulus.

## Bukti
- Output `.venv/bin/pytest -q` (unit lulus, integrasi skip/lulus).
- Output `.venv/bin/python -c "from src.api.infrastructure.mongo import ping; print(ping())"`.
- `git diff --stat` hanya: `requirements.txt`, `src/api/infrastructure/mongo.py`, `tests/test_mongo.py`.

## Metadata
- status: todo
- project: zeus-e2e-sandbox
- owner: hercules
- ticket: -
- mulai: 2026-12-26
- target: 2026-12-26
- mr: -
