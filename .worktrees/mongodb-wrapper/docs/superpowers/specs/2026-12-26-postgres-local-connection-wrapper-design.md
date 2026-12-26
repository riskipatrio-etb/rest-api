# Desain: Wrapper Koneksi PostgreSQL Local

## Tujuan
Menyediakan satu titik akses (wrapper) koneksi ke Postgres local agar modul lain (infrastructure) bisa query tanpa mengulang konfigurasi koneksi, dengan konfigurasi via env dan mudah diuji.

## Lingkup
- Modul `src/api/infrastructure/db.py` untuk Python FastAPI existing.
- Konfigurasi `DATABASE_URL` (env), default ke Postgres local.
- Context manager transaksi: commit otomatis, rollback saat exception, koneksi selalu ditutup.
- Dependency baru `psycopg[binary]` di `requirements.txt`.
- Test unit/integrasi ringan (skip bila Postgres tidak tersedia).

## Di Luar Lingkup
- Repository Postgres untuk `Item` / migrasi tabel (parking).
- SQLAlchemy/ORM, migration tool (Alembic), auth DB, connection pool production tuning.
- Deployment / remote DB.

## Pendekatan
A. **psycopg3 + context manager tipis** (rekomendasi): paling sedikit kode, stdlib-like, native Python 3.11+.
B. SQLAlchemy engine/session: lebih banyak dependency & abstraksi; berguna bila nanti perlu ORM/multi-DB.
C. psycopg2 + SimpleConnectionPool: legacy, kurang didukung untuk Python baru.

## Desain (A)
- `src/api/infrastructure/db.py`:
  - `get_database_url() -> str` baca `DATABASE_URL`, fallback `postgresql://postgres:postgres@localhost:5432/postgres`.
  - `connect() -> psycopg.Connection` buka koneksi baru.
  - `@contextmanager transaction() -> Iterator[Connection]` buka koneksi, commit sukses, rollback saat exception, close di finally.
  - `ping() -> bool` / `SELECT 1` untuk health check koneksi.
- Tidak ada global connection di import time (lazy), sehingga test/import tetap jalan tanpa DB.

## Penanganan Error
- Env tidak ada → pakai default local; koneksi gagal → exception `psycopg.OperationalError` dibiarkan naik (caller yang tangani), pesan error jelas tanpa menelan error.
- Exception di blok transaksi → rollback lalu re-raise.

## Cara Test
- Test tanpa DB: env parsing default/override, context manager rollback/commit memakai fake connection (opsional).
- Test integrasi: `pytest -q` dengan test `ping()` yang `pytest.skip` bila `DATABASE_URL`/Postgres local tidak tersedia.
- Verifikasi manual: `.venv/bin/python -c "from src.api.infrastructure.db import ping; print(ping())"`.

## Asumsi
- Proyek target wrapper adalah Python FastAPI (`src/api`), bukan Node.js.
- Postgres local standar port 5432.

## Pertanyaan Terbuka
1. Nama database/user/password Postgres local yang dipakai? (default saat ini `postgres:postgres@localhost:5432/postgres`)
2. Perlu connection pool atau cukup koneksi per transaksi? (rekomendasi: cukup per transaksi dulu)
3. Apakah dalam scope juga mengganti `InMemoryItemRepository` menjadi implementasi Postgres? (rekomendasi: tidak dulu, YAGNI)
