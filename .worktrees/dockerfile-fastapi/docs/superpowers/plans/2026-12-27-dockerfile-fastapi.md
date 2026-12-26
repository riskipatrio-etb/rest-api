# Plan: Dockerfile FastAPI

## Goal
Satu `Dockerfile` + `.dockerignore` untuk menjalankan aplikasi FastAPI (`src.api.main:app`) di container, listen `0.0.0.0:8000`, dengan endpoint `/health` bisa diakses dari host.

## Architecture
- `Dockerfile` (root): base `python:3.12-slim`, `WORKDIR /app`, `ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1`, `COPY requirements.txt`, `pip install --no-cache-dir -r requirements.txt`, `COPY src ./src`, `EXPOSE 8000`, `CMD ["uvicorn","src.api.main:app","--host","0.0.0.0","--port","8000"]`.
- `.dockerignore`: `.venv`, `__pycache__`, `.pytest_cache`, `node_modules`, `.git`, `.worktrees`, `tests`, `test`, `docs`, `plans`, `*.md`.
- Tanpa `docker-compose`, tanpa stage multi-build (dependency pure-Python, tak perlu compiler).
- Tanpa mengganti `requirements.txt`; runtime tetap membaca `pytest`/`httpx` di image (ukuran lebih besar, `ponytail:` tambah `requirements-prod.txt` bila ukuran image jadi keluhan).

## Tech Stack
Docker, `python:3.12-slim`, FastAPI + Uvicorn (`requirements.txt`).

## Global Constraints
- Tidak menyentuh `src/**`, `test/**`, `tests/**`, `package.json`, `requirements.txt`.
- Hanya menambah 2 file baru di root: `Dockerfile`, `.dockerignore`.
- Image harus start tanpa env var wajib.
- Port container 8000; host mapping bebas (`-p 8000:8000`).
- Tidak ada secret di dalam image.

## Review Focus
- `docker build -t zeus-api .` berhasil dari root.
- `docker run --rm -p 8000:8000 zeus-api` → log uvicorn "Application startup complete".
- `curl -fsS http://localhost:8000/health` → 200 JSON sehat.
- `src/backend/**` (Node) tidak ikut disalin; tidak dibutuhkan FastAPI.
- `.dockerignore` mencegah `.venv`, `node_modules`, `.git` masuk build context.

## Tujuan
`docker build` + `docker run` menjalankan FastAPI health-checkable di port 8000.

## Lingkup
- In: `Dockerfile`, `.dockerignore`.
- Out: Dockerfile Node backend, docker-compose, CI build/push, multi-arch, reverse proxy, deployment.

## Keputusan menunggu
- Q1 Target FastAPI (disetujui pada Approval Desain).
- Q2 Port default 8000 via `EXPOSE 8000` + argumen uvicorn (asumsi dari brainstorming; tidak ada env `PORT`).
- Q3 Python 3.12-slim (asumsi; kode memakai type hint modern, kompatibel 3.11+).
- Q4 Tanpa compose/service pendukung (out of scope).
- Q5 `.dockerignore` mengecualikan test/docs (bukan bagian runtime).

## Task

### T1 — Tambah `Dockerfile`
- File: `Dockerfile`.
- Interface: image listens `0.0.0.0:8000`, entrypoint `uvicorn src.api.main:app`.
- Dependency: -
- Langkah:
  1. Verifikasi pra: `docker run --rm -v "$PWD":/w -w /w python:3.12-slim python -c "import sys; print(sys.version)"` (atau `docker build` pertama akan gagal sebelum file ada).
  2. Tulis `Dockerfile` sesuai Architecture.
  3. Verifikasi: `docker build -t zeus-api .` exit 0.
  4. Commit: `feat: add FastAPI Dockerfile`.
- Verifikasi: `docker build -t zeus-api .` exit 0; output berakhir `naming to docker.io/library/zeus-api`.
- Acceptance: build sukses; `docker image inspect zeus-api --format '{{json .Config.ExposedPorts}}'` memuat `8000/tcp`; `Cmd` berisi `uvicorn`, `src.api.main:app`, `--host`, `0.0.0.0`, `--port`, `8000`.

### T2 — Tambah `.dockerignore`
- File: `.dockerignore`.
- Interface: n/a.
- Dependency: T1 (urutan commit; isi tidak bergantung).
- Langkah:
  1. Tulis `.dockerignore` sesuai Architecture.
  2. Verifikasi: `docker build -t zeus-api .` lalu `docker run --rm zeus-api ls -a /app` → tidak ada `.venv`, `node_modules`, `.git`, `tests`, `test`, `docs`.
  3. Commit: `chore: add Dockerfile dockerignore`.
- Verifikasi: `docker run --rm --entrypoint ls zeus-api -a /app` menampilkan hanya `Dockerfile`-tidak-perlu, `requirements.txt`, `src` (dan dotfile `.dockerenv`/`.python` bila ada); tidak ada `.venv`/`node_modules`.
- Acceptance: build context tidak berisi direktori di daftar ignore; build tetap sukses setelah T2.

### T3 — Smoke test runtime container
- File: n/a (hanya verifikasi).
- Interface: `GET http://localhost:8000/health` → 200.
- Dependency: T1, T2.
- Langkah:
  1. `docker run -d --name zeus-api-smoke -p 8000:8000 zeus-api`
  2. Tunggu ≤10 dtk: `curl -fsS http://localhost:8000/health` → 200.
  3. `docker logs zeus-api-smoke` memuat "Uvicorn running on http://0.0.0.0:8000".
  4. `docker rm -f zeus-api-smoke`.
- Verifikasi: perintah langkah 2 exit 0 dengan body JSON sehat; langkah 3 memuat kalimat di atas.
- Acceptance: container mulai tanpa env var; `/health` 200 dari host; stop bersih.

## Definisi selesai
- `Dockerfile` dan `.dockerignore` ada di root, ter-commit, tanpa perubahan file lain.
- `docker build -t zeus-api .` sukses.
- `docker run -p 8000:8000 zeus-api` + `curl /health` 200.
- `/app` di image tidak memuat `.venv`, `node_modules`, `.git`, `tests`, `docs`.

## Bukti
- Output `docker build -t zeus-api .`.
- Output `docker image inspect zeus-api --format '{{json .Config.ExposedPorts}} {{json .Config.Cmd}}'`.
- Output `curl -i http://localhost:8000/health`.
- Output `docker run --rm --entrypoint ls zeus-api -a /app`.
- `git diff --stat` hanya `Dockerfile`, `.dockerignore`.

## Metadata
- status: todo
- project: zeus-e2e-sandbox
- owner: hercules
- ticket: -
- mulai: 2026-12-27
- target: 2026-12-27
- mr: -
