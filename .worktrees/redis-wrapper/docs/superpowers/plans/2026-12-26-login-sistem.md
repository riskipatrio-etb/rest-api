# Plan: Login Sistem

## Goal
Menyediakan login berbasis API untuk Node existing dan FastAPI, serta melindungi halaman Swagger/docs agar wajib autentikasi, tanpa menambah halaman login browser, redirect, atau dependency baru.

## Architecture
- Node: `src/backend/server.js` memakai middleware existing `ensureAuthenticated` (Basic/Bearer) untuk route statis Swagger/OpenAPI terpilih; `POST /api/login` dan `GET /api/me` existing tidak diubah.
- FastAPI: clean architecture existing — domain `User`/`UserRepository`, application `AuthService` (scrypt + HMAC token), infrastructure `InMemoryUserRepository`, presentation route/schema + middleware Basic untuk `/docs`, `/redoc`, `/openapi.json`.
- Token format mengikuti Node: `username:timestamp_ms:hmac_sha256_hex`, TTL 24 jam, secret `AUTH_SECRET` atau random per proses.
- Tidak ada UI login, redirect setelah login, cookie, logout server-side, atau perubahan data/endpoint produk existing.

## Tech Stack
Node.js ESM + `node:test`; Python 3.10 `.venv`, FastAPI, Pydantic, pytest, stdlib `hashlib`/`hmac`/`base64`/`secrets`. Tanpa dependency baru.

## Global Constraints
- `package.json` dan `requirements.txt` tidak berubah.
- Kredensial default `admin`/`admin123` hanya untuk sandbox/dev.
- `src/api/domain` dan `src/api/application` tidak boleh import framework; `src/api/presentation` tidak boleh import infrastructure langsung.
- Error auth tidak boleh 500 untuk token/header/base64 cacat.
- Basic realm: `ZEUS`.
- Semua perintah verifikasi dijalankan dari root repo.

## Review Focus
- Node dan FastAPI menerima Basic dan Bearer valid, menolak kredensial/token salah/expired dengan 401 tanpa membocorkan token/password.
- Proteksi hanya halaman Swagger/docs; endpoint item/products/graphql existing tetap berperilaku sesuai test.
- `AuthService.validate_token` konsisten dengan TTL dan format token Node; `AUTH_SECRET` dibaca dari env saat wiring.
- Test arsitektur `tests/test_items.py` tetap lulus.
- Test existing yang mengakses halaman Swagger diperbarui hanya dengan header Basic.

## Tujuan
Pengguna API bisa login dan memperoleh token untuk `/api/me` di Node dan FastAPI; halaman Swagger/docs tidak bisa dibuka tanpa kredensial. Hasil: login API tersedia di kedua backend dan Swagger terlindungi.

## Lingkup
- In:
  - Proteksi halaman statis Swagger Node (`/`, `/public/index.html`, `/openapi.json`, `/public/openapi.json`).
  - Auth FastAPI: domain/application/infrastructure, `POST /api/login`, `GET /api/me`, proteksi `/docs`, `/redoc`, `/openapi.json`, `/docs/oauth2-redirect`.
  - Test baru dan penyesuaian test existing yang mengakses Swagger.
  - Dokumentasi README bagian Login.
- Out:
  - Halaman `public/login.html`, redirect browser, sessionStorage/localStorage, cookie HttpOnly, logout server-side/blacklist.
  - Registrasi, reset password, OAuth/SSO, rate limiting, CSRF.
  - Perubahan `POST /api/login`/`GET /api/me` Node, skema token Node, atau endpoint CRUD complexity.
  - Proteksi endpoint `/items` FastAPI dan halaman UI `/graphql` (API `POST /graphql` sudah terautentikasi).
  - Proteksi halaman selain Swagger.

## Keputusan menunggu
- Q1 Mode login: disetujui hanya API, tanpa redirect; tidak membuat halaman login browser. `POST /api/login` mengembalikan `{ token }` dan `GET /api/me` mengembalikan `{ user }`; tidak ada perubahan kontrak Node.
- Q2 Proteksi halaman: disetujui; dipilih HTTP Basic lewat `ensureAuthenticated`/middleware FastAPI agar browser memunculkan prompt native tanpa UI baru. Halaman `/graphql` tetap publik karena API-nya sudah wajib auth.
- Q3 FastAPI: disetujui; login ditambahkan di `src/api` dengan kredensial seed `admin`/`admin123` dan token HMAC format Node.
- Q4 Status error FastAPI: login salah/kosong → 401 `Invalid credentials`; `/api/me` tanpa/invalid auth → 401 `Unauthorized`; field JSON tidak valid → 422 bawaan FastAPI.

## Task

### T1 — Proteksi halaman Swagger Node
- File: `src/backend/server.js`, `test/pageProtection.test.js`, `test/openapiDocs.test.js`.
- Dependency: -
- Interface:
  - `PROTECTED_STATIC = new Set(['/', '/public/index.html', '/openapi.json', '/public/openapi.json'])`.
  - Handler `GET` untuk path di set: set header `WWW-Authenticate: Basic realm="ZEUS"`, panggil `ensureAuthenticated(req, res, async () => { res.removeHeader('WWW-Authenticate'); await serveStatic(req, res, pathname); })`.
  - `POST /api/login`, `GET /api/me`, `/graphql`, `/src/frontend/graphqlClient.js` tidak diubah perilakunya.
- Langkah TDD:
  1. Tulis `test/pageProtection.test.js` dengan server in-process: `GET /` tanpa auth → 401 + header `WWW-Authenticate` cocok `/^Basic realm="ZEUS"/` + body `{ error: 'Missing authorization header' }`; `GET /` Basic `admin:admin123` → 200 `text/html`; `GET /` Bearer token valid → 200; Basic salah → 401; `GET /openapi.json` tanpa auth → 401, Basic valid → 200 `application/json`.
  2. Jalankan `node --test test/pageProtection.test.js` → gagal (saat ini 200 tanpa auth).
  3. Implementasi proteksi di `src/backend/server.js` dan import `ensureAuthenticated` dari `./middleware/auth.js`.
  4. Perbarui `test/openapiDocs.test.js` untuk fetch `/`, `/public/index.html`, `/openapi.json` agar mengirim header Basic `admin:admin123`.
  5. Jalankan `node --test test/pageProtection.test.js test/openapiDocs.test.js test/authApi.test.js` → semua lulus; `npm test` → `fail 0`.
  6. Commit: `feat(auth): protect Swagger static pages with Basic auth`.
- Verifikasi: `npm test` → seluruh test Node lulus, `fail 0`.
- Acceptance: AC-1, AC-2, AC-3.

### T2 — Auth domain, service, dan repository FastAPI
- File: `src/api/domain/user.py`, `src/api/application/auth_service.py`, `src/api/infrastructure/memory_user_repository.py`, `tests/test_auth_service.py`.
- Dependency: -
- Interface:
  - `@dataclass(frozen=True) class User: username: str; password_hash: str`.
  - `class UserRepository(Protocol): def get(self, username: str) -> User | None: ...`.
  - `TOKEN_TTL_MS = 24 * 60 * 60 * 1000`.
  - `class AuthService: __init__(self, users: UserRepository, secret: str | None = None, now_ms: Callable[[], int] = lambda: int(time.time() * 1000)); authenticate(self, username: str, password: str) -> str | None; login(self, username: str, password: str) -> str | None; validate_token(self, token: str) -> str | None`.
  - `InMemoryUserRepository(users: dict[str, User] | None = None)` default `{"admin": User("admin", ADMIN_PASSWORD_HASH)}` dengan hash scrypt yang sama dengan `src/backend/repositories/memory.js` (`admin123`).
- Langkah TDD:
  1. Tulis `tests/test_auth_service.py`: `login('admin','admin123')` cocok `^admin:\d+:[0-9a-f]{64}$`; login salah/kosong/user tidak ada → `None`; `authenticate('ADMIN','admin123') == 'admin'`; `validate_token(token) == 'admin'`; token tamper/format cacat/timestamp masa depan → `None` tanpa exception; token expired dengan mutable clock `now_ms` melewati `TOKEN_TTL_MS` → `None`; user tidak ada di repo → `None`.
  2. Jalankan `.venv/bin/pytest -q tests/test_auth_service.py` → gagal `ModuleNotFoundError`.
  3. Implementasi: `authenticate` lowercase lookup, parse `salt:hash`, `hashlib.scrypt(password, salt, n=16384, r=8, p=1, dklen=64)` dibandingkan `hmac.compare_digest`; `login` generate token HMAC-SHA256 hex atas `username:timestamp_ms`; `validate_token` validasi 3 bagian, timestamp digit, sig 64 hex, HMAC, TTL, dan user ada; secret fallback `secrets.token_hex(32)`.
  4. Jalankan `.venv/bin/pytest -q tests/test_auth_service.py tests/test_items.py` → lulus (termasuk test arsitektur).
  5. Commit: `feat(api): add auth service with scrypt login and HMAC tokens`.
- Verifikasi: `.venv/bin/pytest -q tests/test_auth_service.py tests/test_items.py` → semua lulus.
- Acceptance: AC-4, AC-5.

### T3 — Endpoint login/me FastAPI dan wiring
- File: `src/api/presentation/auth.py`, `src/api/presentation/schemas.py`, `src/api/presentation/routes.py`, `src/api/presentation/app.py`, `src/api/main.py`, `tests/test_auth_api.py`.
- Dependency: T2
- Interface:
  - `LoginRequest(BaseModel): username: str = ""; password: str = ""`.
  - `resolve_user(authorization: str | None, auth_service: AuthService) -> str | None` menerima `Bearer <token>` (via `validate_token`) dan `Basic <base64>` (decode UTF-8, split `:` pertama, `authenticate`); header hilang/scheme lain/base64 rusak → `None`.
  - `build_router(service: ItemService, auth_service: AuthService) -> APIRouter`; `POST /api/login` → 200 `{ token }` atau 401 `{"detail":"Invalid credentials"}`; `GET /api/me` → 200 `{"user":{"username":"admin"}}` atau 401 `{"detail":"Unauthorized"}`.
  - `create_app(service: ItemService, auth_service: AuthService) -> FastAPI`.
  - `src/api/main.py`: `AuthService(InMemoryUserRepository(), secret=os.environ.get("AUTH_SECRET") or None)`.
- Langkah TDD:
  1. Tulis `tests/test_auth_api.py` memakai `TestClient(create_app())` dari `src.api.main`: login valid 200 regex token; login salah dan body `{}` → 401 `Invalid credentials`; `/api/me` tanpa header → 401 `Unauthorized`; Bearer valid → 200 body user admin; Bearer invalid → 401; Basic valid → 200; Basic salah → 401; `GET /items` tetap 200 tanpa auth.
  2. Jalankan `.venv/bin/pytest -q tests/test_auth_api.py` → gagal 404.
  3. Implementasi schema, `presentation/auth.py`, route, update signature `create_app`, wiring `main.py`.
  4. Jalankan `.venv/bin/pytest -q tests/test_auth_api.py tests/test_items.py` → semua lulus.
  5. Commit: `feat(api): add login and me endpoints`.
- Verifikasi: `.venv/bin/pytest -q tests/test_auth_api.py tests/test_items.py` → semua lulus.
- Acceptance: AC-6, AC-7.

### T4 — Proteksi docs/Swagger FastAPI
- File: `src/api/presentation/app.py`, `tests/test_docs_auth.py`.
- Dependency: T3
- Interface: middleware HTTP di `create_app` untuk `DOCS_PATHS = {"/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"}`; jika `resolve_user(request.headers.get("authorization"), auth_service) is None` → `JSONResponse(status_code=401, content={"detail":"Unauthorized"}, headers={"WWW-Authenticate": 'Basic realm="ZEUS"'})`; selain itu lanjut `call_next`.
- Langkah TDD:
  1. Tulis `tests/test_docs_auth.py`: tanpa auth `/docs`, `/redoc`, `/openapi.json` → 401 + header `WWW-Authenticate` cocok `/^Basic realm="ZEUS"/`; Basic `admin:admin123` → `/docs` 200 `text/html`, `/openapi.json` 200 JSON dengan key `openapi` dan `paths`; Bearer valid `/openapi.json` → 200; Basic salah → 401; `/items` tanpa auth → 200.
  2. Jalankan `.venv/bin/pytest -q tests/test_docs_auth.py` → gagal (docs masih 200 tanpa auth).
  3. Tambahkan middleware di `src/api/presentation/app.py`.
  4. Jalankan `.venv/bin/pytest -q tests/test_docs_auth.py tests/test_auth_api.py tests/test_items.py` → semua lulus.
  5. Commit: `feat(api): require auth for FastAPI docs`.
- Verifikasi: `.venv/bin/pytest -q tests/test_docs_auth.py tests/test_auth_api.py tests/test_items.py` → semua lulus.
- Acceptance: AC-8, AC-9.

### T5 — Dokumentasi dan verifikasi penuh
- File: `README.md`.
- Dependency: T4
- Interface: tambah bagian `## Login` berisi endpoint Node existing, endpoint FastAPI baru, contoh `POST /api/login` `{username,password}` → `{token}`, header Bearer/Basic, kredensial dev `admin`/`admin123`, `AUTH_SECRET`, proteksi Swagger/docs, dan catatan tanpa UI/redirect.
- Langkah TDD:
  1. Jalankan `npm test` dan `.venv/bin/pytest -q` sebelum perubahan README → catat baseline lulus.
  2. Perbarui `README.md`.
  3. Jalankan ulang `npm test` → `fail 0`; `.venv/bin/pytest -q` → 0 fail.
  4. Commit: `docs: document login system`.
- Verifikasi: `npm test` → lulus; `.venv/bin/pytest -q` → lulus.
- Acceptance: AC-10.

## Promise Trace (Spec → AC)
- Approval Q1 API-only/no redirect → T1, T3, T5; tanpa halaman login.
- Approval Q2 proteksi halaman → T1, T4.
- Approval Q3 FastAPI login → T2, T3.
- Approval Q4 FastAPI → T2, T3.
- Desain error/token/verifikasi → T2, T3, T4.

## Definisi selesai
- AC-1 `GET /` tanpa auth → 401 dengan `WWW-Authenticate: Basic realm="ZEUS"`.
- AC-2 `GET /`, `/public/index.html`, `/openapi.json`, `/public/openapi.json` dengan Basic atau Bearer valid → 200; Basic salah → 401.
- AC-3 `POST /api/login` Node tetap 200 untuk `admin`/`admin123` dan 401 untuk kredensial salah; `npm test` `fail 0`.
- AC-4 `AuthService.login('admin','admin123')` menghasilkan token pola `admin:<ms>:<64hex>`; kredensial salah → `None`.
- AC-5 `validate_token` menerima token valid/username case-insensitive dan menolak token tamper, malformed, expired (>24 jam), atau user hilang dengan `None` tanpa exception.
- AC-6 `POST /api/login` FastAPI valid → 200 `{token}`; salah/kosong → 401 `Invalid credentials`.
- AC-7 `GET /api/me` FastAPI dengan Bearer/Basic valid → 200 `{"user":{"username":"admin"}}`; tanpa/invalid auth → 401 `Unauthorized`.
- AC-8 `/docs`, `/redoc`, `/openapi.json`, `/docs/oauth2-redirect` tanpa auth → 401 + `WWW-Authenticate` Basic; Basic/Bearer valid → 200.
- AC-9 `GET /items` FastAPI tetap 200 tanpa auth; seluruh `.venv/bin/pytest -q` lulus termasuk test arsitektur.
- AC-10 `npm test` dan `.venv/bin/pytest -q` lulus; README memuat cara login Node dan FastAPI.

## Bukti
- Output `npm test` (ringkasan tests/pass/fail).
- Output `.venv/bin/pytest -q` (ringkasan passed/failed/skipped).
- Diff file pada tiap task dan hash commit tiap task.
- Verifikasi manual opsional: `curl -u admin:admin123 http://127.0.0.1:<port-node>/` → 200; `curl -u admin:admin123 http://127.0.0.1:<port-fastapi>/openapi.json` → 200; `curl -X POST http://127.0.0.1:<port-node>/api/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"admin123"}'` → token.

## Metadata
- status: todo
- project: zeus-e2e-sandbox
- owner: hercules
- ticket: -
- mulai: 2026-12-26
- target: 2026-12-26
- mr: -
