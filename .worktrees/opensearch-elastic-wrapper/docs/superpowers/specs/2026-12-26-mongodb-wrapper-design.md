# Desain: Wrapper MongoDB

## Tujuan
Satu titik akses MongoDB untuk modul infrastructure (`src/api`) agar modul lain bisa akses database/collection tanpa menduplikasi konfigurasi client, mengikuti pola wrapper MinIO yang sudah ada (`src/api/infrastructure/storage.py`), dengan konfigurasi via env dan mudah diuji.

Tidak ada kode MongoDB di repo saat ini; permintaan "bikinin wrapper mongodb" belum menentukan target modul, konfigurasi, dan operasi.

## Lingkup
- In (usulan): `src/api/infrastructure/mongo.py` — config env `MONGODB_URI` (default `mongodb://localhost:27017`), `MONGODB_DB` (default `zeus`), lazy client (`get_client`), lazy database (`get_database`), helper collection, `ping()` untuk health check, validasi nama collection/kosong; dependency `pymongo` di `requirements.txt`; test pytest unit dengan fake/monkeypatch (tanpa MongoDB) + test integrasi `skip` bila MongoDB tidak tersedia.
- Out: migrasi/repository `Item` ke MongoDB, perubahan API/route, skema/indeks domain, auth MongoDB (SRV/Atlas), transaction, replica set, deployment/Mongo server, frontend.

## Pendekatan
A. **`pymongo` + wrapper tipis lazy (rekomendasi)**: konsisten dengan pola `storage.py` (config dataclass, `_client` lazy, validasi input, error diteruskan). Paling sedikit kode, sinkron, cocok dengan FastAPI sinkron yang ada.
B. `motor` (async): cocok bila route FastAPI diubah async; menambah ketergantungan async ke codebase sinkron saat ini → tidak YAGNI.
C. `mongomock` untuk test: tidak perlu dependency baru; fake/monkeypatch seperti `tests/test_storage.py` cukup.

## Desain (A)
- `src/api/infrastructure/mongo.py`:
  - `@dataclass(frozen=True) MongoConfig(uri, db_name)` + `get_mongo_config()` dari env.
  - `get_client()`: lazy `from pymongo import MongoClient`, cache `_client` global (di-reset di test), `serverSelectionTimeoutMS` kecil agar gagal cepat.
  - `get_database()`: `get_client()[db_name]`.
  - `get_collection(name)`: validasi nama non-empty string, kembalikan `get_database()[name]`.
  - `ping()`: `get_client().admin.command("ping")` → `bool`.
  - Tidak ada koneksi saat import (lazy), sehingga import/test tanpa MongoDB tetap jalan.
- Docstring pemakaian singkat di atas modul seperti `storage.py`.

## Penanganan Error
- Env tidak ada → pakai default local; config invalid → `ValueError` dengan pesan jelas.
- Nama collection/kosong/bukan string → `ValueError`.
- Error koneksi/operasi `pymongo` (`ServerSelectionTimeoutError`, dll) dibiarkan naik, tidak ditelan.
- `ping()` mengembalikan `False` untuk kegagalan koneksi? **Terbuka**: rekomendasi biarkan exception naik agar konsisten dengan wrapper MinIO, atau tangkap khusus di `ping()`.

## Cara Test
- `tests/test_mongo.py` (pytest, tanpa server MongoDB): config default/override env, lazy import/client, validasi nama collection, `get_collection`/`get_database` pakai fake client (monkeypatch `_client`), reset `_client` autouse.
- Test integrasi opsional `ping()` di-`pytest.skip` bila MongoDB/MONGODB_URI tidak tersedia.
- Verifikasi: `.venv/bin/pytest -q`.

## Asumsi
- Target wrapper adalah Python FastAPI (`src/api`), bukan Node.js (pola sebelumnya: wrapper MinIO).
- MongoDB local standar port 27017, tanpa auth default.

## Pertanyaan Terbuka
1. Target modul: Python FastAPI (`src/api/infrastructure`) atau Node.js backend? (rekomendasi: Python, konsisten wrapper MinIO)
2. Cakupan operasi: cukup `get_client/get_database/get_collection/ping`, atau perlu helper CRUD (find/insert/update/delete)? (rekomendasi: minimal dulu, YAGNI)
3. Default URI + nama database: `mongodb://localhost:27017` dan `zeus`? (rekomendasi: ya, bisa override via env)
4. Apakah perlu `Item`/data existing dipindah ke MongoDB? (rekomendasi: tidak dulu)
5. Perlu `ping()` return `False` saat gagal atau biarkan exception naik? (rekomendasi: exception naik)
