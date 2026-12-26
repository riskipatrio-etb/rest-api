# [PLAN] REST API Python FastAPI Clean Architecture

## Tujuan
Menyediakan REST API Python berbasis FastAPI dengan struktur clean architecture (domain, application, infrastructure, presentation) agar mudah diuji dan dikembangkan. Scope awal: skeleton API + satu resource contoh + test.

## Lingkup
- In: struktur `src/api` (domain/application/infrastructure/presentation), endpoint health, satu resource contoh (CRUD item in-memory), validasi Pydantic, error handler, test pytest, `requirements.txt`/`pyproject.toml`.
- Out: autentikasi/otorisasi, database nyata (Postgres/MySQL), deployment, frontend.

## Keputusan menunggu
- Q1 Domain/resource: resource contoh apa? Usul: `item` (field `id`, `name`, `description`).
- Q2 Penyimpanan: in-memory repository untuk tahap awal, atau langsung SQLite/SQLAlchemy?
- Q3 Auth: perlu API key/JWT sejak awal atau ditunda?
- Q4 Versi Python & tooling: Python 3.11+ dengan `uv`/`pip` + `pytest`?

## Definisi selesai
- AC-1 `GET /health` mengembalikan 200 `{"status":"ok"}`.
- AC-2 `POST /items` validasi payload; 201 saat valid, 422 saat invalid.
- AC-3 `GET /items/{id}` 200 jika ada, 404 jika tidak ada.
- AC-4 `PUT /items/{id}` dan `DELETE /items/{id}` berfungsi dengan status/error sesuai (200/204, 404).
- AC-5 Layer terpisah: presentation tidak mengimpor infrastruktur langsung; domain bebas framework.
- AC-6 Test pytest untuk kasus normal, gagal, dan tidak ditemukan lulus.
- `npm test` lulus (bila relevan); test Python dijalankan via `pytest`.

## Bukti
- Output `pytest -q`, struktur diff, daftar endpoint.

## Task Breakdown
- T1 Setup proyek: struktur folder, dependency FastAPI + uvicorn + pytest, entrypoint. Dep: -
- T2 Domain + use case item (entity, repository interface, service). Dep: T1
- T3 Infrastructure: in-memory repository (atau DB sesuai Q2). Dep: T2
- T4 Presentation: router item, schema Pydantic, error handler, health endpoint. Dep: T3
- T5 Test pytest: normal, invalid, 404, health. Dep: T4
- T6 Verifikasi: jalankan test + smoke uvicorn, dokumentasi singkat cara jalan. Dep: T5

## Asumsi dan risiko
- Asumsi: resource contoh `item`; penyimpanan in-memory kecuali Q2 memilih DB.
- Risiko: perubahan pilihan DB/auth setelah implementasi menambah pekerjaan; hindari over-engineering di luar scope.

## Metadata
- status: todo
- project: zeus-e2e-sandbox
- owner: hercules
- ticket: -
- mulai: 2026-12-26
- target: 2026-12-26
- mr: -
