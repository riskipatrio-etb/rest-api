# Desain: Dockerfile untuk Menjalankan Project

## Tujuan
Menyediakan cara standar menjalankan project ini di container lewat `Dockerfile` di root repo, dengan perintah build/run yang sederhana dan hasil image yang tidak membawa file lokal/test yang tidak diperlukan.

Repo berisi dua aplikasi:
- Node.js backend (`src/backend/server.js`) — hanya mengekspor `createServer()`, belum ada entrypoint `listen` maupun script `start`.
- Python FastAPI (`src/api/main.py`) — sudah punya entrypoint `uvicorn src.api.main:app` dan endpoint `/health`.

Karena belum jelas aplikasi mana yang dimaksud "this project", desain ini mengusulkan target utama FastAPI dan mencatat pilihan Node sebagai pertanyaan terbuka.

## Lingkup
- File `Dockerfile` di root repo untuk menjalankan aplikasi FastAPI dengan `uvicorn`.
- File `.dockerignore` agar konteks build tidak menyertakan `.git`, `.venv`, `node_modules`, cache, worktree, docs/plans, dan test.
- Instruksi build/run ringkas di README (opsional, ditambahkan saat implementasi bila disetujui).
- Verifikasi lokal: build image, jalankan container, cek `GET /health`.

## Di Luar Lingkup
- `docker-compose` multi-service (Node + FastAPI + MinIO/Postgres/Redis/OpenSearch).
- Menambah entrypoint/start script Node bila target akhirnya Node.
- Multi-stage build, image publish/registry, CI/CD, Kubernetes/manifest deploy.
- Perubahan kode aplikasi, dependency baru, migrasi storage dari in-memory, healthcheck lanjutan.
- Optimasi ukuran image di luar pemisahan kebutuhan runtime minimal.

## Pendekatan
A. **Satu Dockerfile untuk FastAPI (rekomendasi)**: paling sedikit kode, aplikasi sudah punya entrypoint jelas dan `/health`. Gunakan base Python slim, install `requirements.txt`, copy kode yang dibutuhkan, jalankan `uvicorn --host 0.0.0.0 --port ${PORT:-8000}`. Cocok dengan YAGNI.
B. Dockerfile untuk Node backend: butuh menambah entrypoint `listen` (atau `CMD` yang mengimpor `createServer`), karena repo hanya punya factory server. Lebih banyak perubahan dan tidak jelas port/env production yang diinginkan.
C. Dua Dockerfile / compose untuk Node + FastAPI: menjalankan seluruh repo sekaligus, tetapi menambah kompleksitas orkestrasi dan dependency eksternal yang belum dipakai aplikasi. Tidak direkomendasikan untuk permintaan awal.

## Desain (A)
- `Dockerfile`:
  - `FROM python:3.11-slim` (mendukung sintaks `X | None`; bisa disesuaikan ke 3.10/3.12).
  - `WORKDIR /app`.
  - Copy `requirements.txt` lebih dulu, lalu `pip install --no-cache-dir -r requirements.txt` agar layer cache dependency stabil.
  - Copy `src/` dan file runtime lain yang dibutuhkan (minimal `src/api` dan `src/__init__` bila ada); jangan copy test/docs/node.
  - Jalankan sebagai user non-root (tambahan kecil untuk keamanan).
  - `EXPOSE 8000`.
  - `CMD ["sh", "-c", "uvicorn src.api.main:app --host 0.0.0.0 --port ${PORT:-8000}"]` agar port bisa di-override via env `PORT` tanpa hardcode berlebih.
- `.dockerignore`: `.git`, `.venv`, `node_modules`, `__pycache__`, `.pytest_cache`, `.worktrees`, `docs`, `plans`, `test`, `tests`, `*.pyc`, `QA_REPORT.md`, `package*.json`, `pytest.ini`.
- Build/run:
  - `docker build -t zeus-e2e-sandbox .`
  - `docker run --rm -p 8000:8000 zeus-e2e-sandbox`
  - Cek: `curl http://localhost:8000/health` → `{"status":"ok"}`.
- Env yang relevan: `PORT` (default 8000); wrapper MinIO membaca env sendiri saat dipakai, tidak perlu dikonfigurasi untuk start `/health`.

## Penanganan Error
- Dependency gagal di-install → build gagal dengan output pip, tidak ada fallback diam-diam.
- Port sudah dipakai di host → `docker run -p` gagal; user mengganti mapping port.
- Env `PORT` kosong/tidak valid → `uvicorn` gagal start dengan pesan jelas; default 8000 hanya bila tidak diset.
- Import aplikasi gagal (mis. dependency kurang) → container exit non-zero, terlihat di `docker logs`.
- Aplikasi tidak terhubung ke MinIO saat start karena client lazy; kegagalan storage baru muncul saat endpoint storage dipanggil (di luar scope dockerfile).

## Cara Test
- Build image berhasil: `docker build -t zeus-e2e-sandbox .`.
- Container start dan `curl -s http://localhost:8000/health` mengembalikan `{"status":"ok"}`.
- Smoke endpoint items: `POST /items` lalu `GET /items` berhasil di container.
- Override port: jalankan dengan `-e PORT=9000 -p 9000:9000`, cek `/health`.
- Tidak ada file test/.venv/node_modules di dalam image (cek `docker run --rm zeus-e2e-sandbox ls /app`).
- Pastikan `npm test` dan `.venv/bin/pytest -q` tetap lulus di host (tidak ada perubahan kode aplikasi).

## Asumsi
- "This project" yang dimaksud adalah FastAPI API Python sesuai README bagian FastAPI dan adanya entrypoint `uvicorn`.
- Python 3.10+ tersedia di base image; memilih 3.11-slim sebagai default aman.
- Port aplikasi boleh di-override lewat env `PORT`, default 8000.
- Image hanya perlu menjalankan aplikasi; test tidak dijalankan di dalam image.
- Tidak ada kebutuhan menghubungkan MinIO/Postgres/Redis/OpenSearch untuk start awal.

## Pertanyaan Terbuka
1. Aplikasi mana yang harus dijalankan di container: FastAPI Python, Node.js backend, atau keduanya? (rekomendasi: FastAPI)
2. Port default yang diinginkan: 8000 atau port lain? (rekomendasi: 8000, override via `PORT`)
3. Versi Python base image: 3.10, 3.11, atau 3.12? (rekomendasi: 3.11-slim)
4. Apakah perlu `docker-compose` dan service pendukung (MinIO/Postgres/Redis/OpenSearch) sekarang, atau cukup satu Dockerfile? (rekomendasi: satu Dockerfile dulu)
5. Apakah `requirements.txt` perlu dipisah menjadi runtime vs dev/test agar pytest/httpx tidak masuk image? (rekomendasi: belum, tetap satu file untuk kesederhanaan)
6. Apakah perlu menambahkan healthcheck Dockerfile (`HEALTHCHECK`) dan user non-root? (rekomendasi: user non-root ya, healthcheck opsional)
