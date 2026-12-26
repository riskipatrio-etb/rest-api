# Plan: Wrapper Koneksi PostgreSQL Local

## Goal
Menyediakan satu modul `src/api/infrastructure/db.py` sebagai satu titik koneksi/transaksi Postgres local untuk backend FastAPI existing, terkonfigurasi via `DATABASE_URL`, tanpa koneksi di import time.

## Architecture
- `src/api/infrastructure/db.py` (lapisan infrastructure, boleh import `psycopg`; tidak diimpor `presentation`/`domain`/`application`).
- `psycopg3` native connection context manager dipakai langsung untuk commit/rollback/close; wrapper hanya menambah pembacaan env + `ping()`.
- Tidak ada pool, tidak ada ORM, tidak ada perubahan wiring `main.py`/repository.

## Tech Stack
Python 3.10+ (`.venv`), `psycopg[binary]>=3.1,<4`, pytest, FastAPI existing.

## Global Constraints
- Tidak ada koneksi global saat import modul.
- `requirements.txt` tetap pinned range (`>=3.1,<4`).
- Tidak menyentuh `InMemoryItemRepository`, `main.py`, `presentation/*`, `domain/*`, `application/*`.
- `test_items.py` (framework isolation + presentation isolation) harus tetap lulus.
- Error koneksi tidak ditelan di `transaction()`; `ping()` menangkap `psycopg.OperationalError` dan mengembalikan `False`.
- Tanpa placeholder; verifikasi tiap task dijalankan via `.venv/bin/pytest -q`.

## Review Focus
- `transaction()` benar rollback saat exception lalu re-raise dan tetap menutup koneksi.
- `get_database_url()` fallback default saat env kosong/tidak diset.
- `ping()` mengembalikan `False` tanpa raise bila Postgres mati, dan tidak meninggalkan koneksi terbuka.
- Test tidak bergantung pada Postgres nyata (unit test pakai fake/monkeypatch); test integrasi skip bila DB tidak tersedia.

## Tujuan
Modul lain (infrastructure) bisa query Postgres local tanpa mengulang konfigurasi koneksi, dengan transaksi otomatis commit/rollback dan health check `ping()`. Hasil: `from src.api.infrastructure.db import transaction, ping` siap dipakai, tanpa mengubah fitur API yang ada.

## Lingkup
- In:
  - `requirements.txt`: tambah `psycopg[binary]>=3.1,<4`.
  - `src/api/infrastructure/db.py`: `DEFAULT_DATABASE_URL`, `get_database_url()`, `connect()`, `transaction()`, `ping()`.
  - `tests/test_db.py`: unit test env parsing + transaksi fake + `ping()` fake; integration test skip bila DB tidak ada.
- Out:
  - `PostgresItemRepository` / migrasi tabel, wiring `main.py` ke DB.
  - SQLAlchemy/ORM, Alembic, connection pool, auth DB, remote/deploy.

## Keputusan menunggu
- Q1 Kredensial DB: default `postgresql://postgres:postgres@localhost:5432/postgres` (dari desain & approval); override lewat `DATABASE_URL`. Tidak perlu perubahan kode bila kredensial local berbeda.
- Q2 Pool: belum dipakai; koneksi per transaksi. Tambah pool hanya bila ada beban nyata (di luar scope).
- Q3 Repository Postgres: tidak dikerjakan (parking, YAGNI), sesuai desain disetujui.

## Task

### T1 — Tambah dependency psycopg3
- File: `requirements.txt`.
- Interface: n/a.
- Dependency: -
- Langkah TDD:
  1. Test gagal: jalankan `.venv/bin/python -c "import psycopg"` → `ModuleNotFoundError`.
  2. Tambah baris `psycopg[binary]>=3.1,<4` ke `requirements.txt`.
  3. Jalankan `.venv/bin/pip install -r requirements.txt`.
  4. Jalankan `.venv/bin/python -c "import psycopg; print(psycopg.__version__)"`.
  5. Commit: `chore: add psycopg3 dependency`.
- Verifikasi: perintah langkah 4 → cetak versi `3.x` tanpa error; `.venv/bin/pytest -q` → semua test existing lulus.
- Acceptance: `requirements.txt` memuat `psycopg[binary]>=3.1,<4`; `psycopg` importable di `.venv`.

### T2 — Implementasi `db.py` + unit test
- File: `src/api/infrastructure/db.py`, `tests/test_db.py`.
- Interface:
  - `DEFAULT_DATABASE_URL: str = "postgresql://postgres:postgres@localhost:5432/postgres"`
  - `get_database_url() -> str` — `os.environ.get("DATABASE_URL") or DEFAULT_DATABASE_URL`.
  - `connect() -> psycopg.Connection` — `psycopg.connect(get_database_url())`.
  - `transaction() -> Iterator[psycopg.Connection]` — `@contextmanager`; `with psycopg.connect(get_database_url()) as conn: yield conn` (commit sukses, rollback saat exception, close otomatis oleh psycopg3).
  - `ping() -> bool` — `try: with transaction() as conn: conn.execute("SELECT 1"); return True; except psycopg.OperationalError: return False`.
- Dependency: T1.
- Langkah TDD:
  1. Tulis `tests/test_db.py` unit test yang gagal karena modul belum ada:
     - `test_default_url(monkeypatch)`: hapus `DATABASE_URL` → `get_database_url() == DEFAULT_DATABASE_URL`; env kosong `""` juga fallback.
     - `test_env_override(monkeypatch)`: set `DATABASE_URL=postgresql://u:p@localhost:5432/x` → sama persis.
     - `test_transaction_commit(monkeypatch)`: ganti `db.psycopg.connect` dengan factory ke `FakeConn` (context manager yang mencatat `__enter__`, `__exit__`; menerima exception → catat rollback, tanpa raise; tanpa exception → catat commit; selalu catat close). Pakai `with db.transaction() as conn:` → `commit` tercatat, `rollback` tidak, `close` tercatat.
     - `test_transaction_rollback_reraise(monkeypatch)`: `pytest.raises(RuntimeError)` di dalam `with db.transaction(): raise RuntimeError("boom")` → `rollback` tercatat, `commit` tidak, `close` tercatat, exception sama naik.
     - `test_ping_true(monkeypatch)`: fake connect mengembalikan conn yang `execute` mencatat SQL `"SELECT 1"` → `ping() is True`.
     - `test_ping_false_when_unreachable(monkeypatch)`: fake `psycopg.connect` raise `psycopg.OperationalError("down")` → `ping() is False` (tidak raise).
     - `test_no_connection_at_import()`: `importlib.reload(db)` dengan `psycopg.connect` dipatch raise `AssertionError("connect dipanggil saat import")` → reload sukses.
     - `test_db_module_imports_only_infrastructure_safe()`: `db.py` tidak diimpor oleh `src/api/presentation/*.py` (scan AST seperti `test_items.py`).
  2. Jalankan `.venv/bin/pytest -q tests/test_db.py` → gagal `ModuleNotFoundError`.
  3. Tulis `src/api/infrastructure/db.py` sesuai interface di atas.
  4. Jalankan `.venv/bin/pytest -q tests/test_db.py` → semua lulus.
  5. Commit: `feat: add postgres db wrapper`.
- Verifikasi: `.venv/bin/pytest -q tests/test_db.py` → semua lulus tanpa Postgres berjalan.
- Acceptance:
  - Semua unit test T2 lulus tanpa DB nyata (fake hanya, tidak ada koneksi network).
  - `transaction()` commit saat sukses, rollback + re-raise saat exception, close selalu.
  - Import module tidak memanggil `connect()`.
  - `.venv/bin/pytest -q` tetap lulus (termasuk `test_items.py`).

### T3 — Integration test ping + verifikasi penuh
- File: `tests/test_db.py` (tambahan).
- Interface: n/a (pakai `db.ping()`).
- Dependency: T2.
- Langkah TDD:
  1. Tambah `test_ping_local_postgres()`:
     ```python
     def test_ping_local_postgres() -> None:
         if not db.ping():
             pytest.skip("Postgres local tidak tersedia")
         assert db.ping() is True
     ```
  2. Jalankan `.venv/bin/pytest -q tests/test_db.py::test_ping_local_postgres` → `SKIPPED` (DB mati) atau `PASSED` (DB hidup), keduanya hasil valid.
  3. Jalankan `.venv/bin/pytest -q` → seluruh suite lulus (1 skipped bila DB mati).
  4. Jalankan verifikasi manual `.venv/bin/python -c "from src.api.infrastructure.db import ping; print(ping())"` → `False` bila DB mati, `True` bila Postgres local siap.
  5. Commit: `test: add postgres ping integration test`.
- Verifikasi: `.venv/bin/pytest -q` exit 0; tidak ada failure/error.
- Acceptance: test integrasi skip (bukan fail) saat Postgres mati; lulus saat Postgres hidup; seluruh suite existing tetap hijau.

## Definisi selesai
- `psycopg[binary]>=3.1,<4` ada di `requirements.txt` dan terpasang di `.venv`.
- `src/api/infrastructure/db.py` menyediakan `DEFAULT_DATABASE_URL`, `get_database_url()`, `connect()`, `transaction()`, `ping()` sesuai interface.
- Unit test `tests/test_db.py` lulus tanpa DB; integration test skip/lulus sesuai ketersediaan DB.
- Tidak ada perubahan pada `main.py`, repository in-memory, `presentation`, `domain`, `application`.
- `.venv/bin/pytest -q` lulus.

## Bukti
- Output `.venv/bin/pytest -q` (unit lulus, integrasi skip/lulus).
- Output `.venv/bin/python -c "from src.api.infrastructure.db import ping; print(ping())"`.
- `git diff --stat` hanya: `requirements.txt`, `src/api/infrastructure/db.py`, `tests/test_db.py`.

## Metadata
- status: todo
- project: zeus-e2e-sandbox
- owner: hercules
- ticket: -
- mulai: 2026-12-26
- target: 2026-12-26
- mr: -
