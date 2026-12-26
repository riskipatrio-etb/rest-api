# Plan: API Profile

## Goal
Menyediakan `GET /api/profile` dan `PATCH /api/profile` di backend Node existing untuk user terautentikasi (Bearer), dengan validasi, konflik, dan perilaku error sesuai pola repo; tanpa dependency baru dan tanpa mengubah kontrak `/api/me` maupun CRUD admin `/api/users`.

## Architecture
- Node ESM existing: route baru `src/backend/routes/profile.js` didaftarkan di `src/backend/server.js` sebagai `/api/profile`.
- Auth memakai `requireBearer` existing (Bearer saja, sesuai desain A).
- Store: `repositories/memory.js` menambah map `profiles` (`username -> { displayName, email }`) dan helper `publicProfile(username)` yang menggabungkan `username`, `role`, `displayName`, `email`; hash password tidak pernah ikut.
- Usecase: `usecases/users.js` menambah `getProfile(username)` dan `updateProfile(username, value)`; rename tetap memakai `renameUser` agar hash/role ikut pindah, dan map `profiles` dipindahkan/dihapus sinkron.
- Validasi: `validation.js` menambah `validateProfileFields(input)` untuk field yang diizinkan (`username` opsional, `displayName`, `email`, `currentPassword`+`password` untuk ganti password).
- Handler `PATCH` menolak `role` dan field tak dikenal (400) agar tidak ada eskalasi, validasi → 400, username sudah dipakai user lain → 409.
- Ganti password: wajib `currentPassword` valid (`authenticate`) dan `password` valid (min 6); tanpa `currentPassword` → 400 `Current password required`; password lama salah → 400 `Invalid current password`.
- Rename username via PATCH: token lama menjadi tidak valid karena token mengikat username; respons 200 mengembalikan `{ profile }`, klien login ulang (tidak ada endpoint refresh di scope).

## Tech Stack
Node.js ESM, `node:test`, `assert/strict`, `fetch` in-process `createServer()`. Tanpa dependency baru. FastAPI `.venv` tidak diubah.

## Global Constraints
- Tidak mengubah `package.json`, `requirements.txt`, `/api/login`, `/api/me`, `/graphql`, `/api/users`, `/api/products`.
- Field sensitif (hash password) tidak pernah dikembalikan; jangan memakai nama field `password` di respons.
- Error tanpa/invalid token → 401 dari `requireBearer`; JSON rusak/field invalid → 400; konflik username → 409; method selain GET/PATCH → 405; path `/api/profile/...` tidak dikenal → 404.
- Semua verifikasi dijalankan dari root repo: `npm test`; `.venv/bin/pytest -q` tetap lulus.
- Test memakai user unik per test dan membersihkan store atau membuat user lewat `/api/users` (admin) agar test tidak saling mengotori.

## Review Focus
- `GET /api/profile` hanya untuk pemilik token; tidak ada akses profil user lain.
- `PATCH` hanya field profil; `role` tidak bisa diubah (400), username duplikat 409.
- Ganti password memverifikasi password lama, menyimpan hash baru, dan login dengan password baru berhasil; respons tidak memuat hash/plaintext.
- Rename username tidak meninggalkan entry lama di `USERS`, `roles`, `profiles`; username baru bisa login dan token baru valid.
- Test validasi, 401, 405, 404, JSON rusak, konflik 409, dan respons tanpa hash.

## Tujuan
Menyelesaikan API profile di backend Node: user yang login dapat membaca profilnya dan mengubah profil sendiri (username, displayName, email, ganti password dengan konfirmasi), dengan validasi dan error yang konsisten.

## Lingkup
- In:
  - `GET /api/profile` (Bearer) → 200 `{ profile }`.
  - `PATCH /api/profile` (Bearer) → 200 `{ profile }`; field `username`, `displayName`, `email`, `currentPassword`+`password`.
  - Validasi field, konflik username 409, method salah 405, path turunan 404.
  - Test `test/profileApi.test.js`; dokumentasi ringkas README bila perlu.
- Out:
  - Backend FastAPI (`src/api`) dan auth-nya.
  - `GET /api/me` existing, CRUD admin `/api/users`.
  - Avatar/upload/gambar, profil publik user lain, social link.
  - Refresh token/blacklist/rate limit/CSRF, persistensi DB.
  - Endpoint logout/UI browser.

## Keputusan menunggu
- Q1 Backend target: disetujui Node (`src/backend`, sudah ada auth/user store/validasi).
- Q2 Field profil: disetujui `username` + `displayName` (field tambahan awal) dan `email` opsional; ganti password tetap di endpoint yang sama dengan `currentPassword` + `password` sesuai desain; mengubah `role` ditolak.
- Q3 Endpoint baca: disetujui `GET /api/profile` baru (bukan hanya mengandalkan `/api/me`), respons `{ profile }` konsisten dengan desain.
- Q4 Profil publik user lain: disetujui di luar scope.
- Q5 Hak ubah: disetujui hanya pemilik token untuk dirinya sendiri; admin tetap memakai `/api/users` untuk user lain.
- Q6 (asumsi yang perlu konfirmasi saat approval): PATCH dengan `password` tanpa `currentPassword` → 400; password lama salah → 400 `Invalid current password`; rename username tidak mengeluarkan token baru sehingga klien perlu login ulang.

## Task

### T1 — Store profil dan validasi field
- File: `src/backend/repositories/memory.js`, `src/backend/validation.js`, `src/backend/usecases/users.js`.
- Dependency: -
- Interface:
  - `profiles: Map<string, { displayName?: string, email?: string }>` default kosong; tampilan default memakai string kosong bila belum diisi.
  - `publicProfile(username)` → `{ username, role, displayName: string, email: string }`; tidak pernah memuat hash/password.
  - `getProfile(username)` → hasil `publicProfile`; `updateProfile(username, value)` melakukan:
    - validasi `value` sudah dilakukan route;
    - jika `value.username` ada dan berbeda: `renameUser(username, value)` lalu pindahkan `profiles` ke nama baru dan hapus nama lama;
    - field `displayName`/`email` disimpan di `profiles`; `value.password` di-hash lewat `renameUser`;
    - mengembalikan `publicProfile(nextName)`.
  - `validateProfileFields(input)`:
    - key yang diizinkan hanya `username`, `displayName`, `email`, `password`, `currentPassword`; key lain (termasuk `role`) → `{ error: 'Invalid field' }`.
    - `username`: opsional; bila ada harus string cocok `USERNAME_RE` (lowercase) else `{ error: 'Invalid username' }`.
    - `displayName`: opsional; bila ada harus string, `trim()`, panjang 1..64 else `{ error: 'Invalid displayName' }`.
    - `email`: opsional; bila ada harus string, format `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, lowercase, max 254 else `{ error: 'Invalid email' }`.
    - `password`: opsional; bila ada: harus string length >= 6 else `{ error: 'Invalid password' }`; wajib disertai `currentPassword` string non-empty else `{ error: 'Current password required' }`. `currentPassword` tanpa `password` → `{ error: 'Invalid field' }`.
    - Hasil `{ value }` hanya field yang dikirim; bila `password` ada sertakan `currentPassword`.
  - `getProfile`/`updateProfile` diekspor dari `usecases/users.js`; `deleteUser` juga menghapus entry `profiles`.
- Langkah TDD:
  1. Tambah test unit kecil di `test/profileApi.test.js` bagian store/validasi (atau `test/profileUnit.test.js`): `validateProfileFields` menolak `role`, username salah, email salah, displayName kosong/terlalu panjang, password tanpa currentPassword, password < 6; menerima `displayName: '  Adi  '` → `'Adi'`, email lowercase; `publicProfile('admin')` punya key `username`,`role`,`displayName`,`email` dan tidak punya `password`.
  2. Jalankan `node --test test/profileUnit.test.js` → gagal (`validateProfileFields is not a function` / `getProfile is not exported`).
  3. Implementasi minimal di `memory.js`, `validation.js`, `usecases/users.js`.
  4. Jalankan `node --test test/profileUnit.test.js test/refactor.test.js test/usersApi.test.js test/auth.test.js` → lulus.
  5. Commit: `feat(profile): add profile store and validation`.
- Verifikasi: `node --test test/profileUnit.test.js test/refactor.test.js test/usersApi.test.js test/auth.test.js` → semua lulus.
- Acceptance: AC-1, AC-2, AC-8.
- Dependency: -

### T2 — Route GET/PATCH /api/profile dan wiring server
- File: `src/backend/routes/profile.js`, `src/backend/server.js`.
- Dependency: T1
- Interface:
  - `profileRoute(req, res, pathname)`:
    - `pathname !== '/api/profile'` → 404 `{ error: 'Not found' }`.
    - semua method lewat `requireBearer` terlebih dahulu sehingga tanpa/invalid Bearer → 401 existing.
    - setelah auth, selain `GET`/`PATCH` → 405 `{ error: 'Method not allowed' }`.
    - `GET` → `res.status(200).json({ profile: getProfile(req.user.username) })`.
    - `PATCH`: `readJson`; invalid/null → 400 dari `readJson`; `validateProfileFields` error → 400 `{ error }`; bila `value.username` ada dan berbeda dan `userExists(value.username)` → 409 `{ error: 'Username already exists' }`; bila `value.password` ada: verifikasi `currentPassword` terhadap user saat ini memakai `authenticate(req.user.username, value.currentPassword)`; gagal → 400 `{ error: 'Invalid current password' }`; panggil `updateProfile(req.user.username, value)` (tanpa `currentPassword` di value) → 200 `{ profile }`.
  - `server.js`: import `profileRoute`, tambahkan `['/api/profile', profileRoute]` ke `routes`.
  - Pastikan `authenticate` untuk verifikasi password lama tidak mengecek user baru sebelum rename; verifikasi dilakukan sebelum rename.
- Langkah TDD:
  1. Tulis `test/profileApi.test.js` (server in-process, helper Bearer `generateToken`): 401 tanpa token/invalid untuk GET dan PATCH; GET valid admin → 200 `{ profile: { username: 'admin', role: 'admin', displayName: '', email: '' } }` dan tanpa string hash/`password`; PATCH valid `{ displayName: 'Administrator', email: 'ADMIN@Example.com' }` → 200 profile terupdate; GET berikutnya mencerminkan perubahan; 400 `{ role: 'user' }`, `{ displayName: '' }`, `{ email: 'bad' }`, JSON rusak `'{oops'`, body `[]`; 405 `PUT`/`DELETE`, 404 `/api/profile/x`; 409 username yang sudah ada (`admin` → buat user lain dulu atau PATCH user alice ke `admin`); admin masih bisa `/api/users` dan `/api/me` unchanged.
  2. Jalankan `node --test test/profileApi.test.js` → gagal 404 (route belum ada).
  3. Implementasi `routes/profile.js` dan daftarkan di `server.js`.
  4. Jalankan `node --test test/profileApi.test.js test/usersApi.test.js test/authApi.test.js` → lulus.
  5. Commit: `feat(profile): add GET and PATCH /api/profile`.
- Verifikasi: `node --test test/profileApi.test.js test/usersApi.test.js test/authApi.test.js` → semua lulus.
- Acceptance: AC-3, AC-4, AC-5, AC-7.
- Dependency: T1

### T3 — Test ganti password dan rename username
- File: `test/profileApi.test.js`, `src/backend/usecases/users.js` (hanya bila bug ditemukan).
- Dependency: T2
- Interface:
  - `PATCH /api/profile` dengan `{ currentPassword: 'admin123', password: 'newpass1' }` → 200; `POST /api/login` password lama → 401, password baru → 200 token.
  - `PATCH` ganti password dengan `currentPassword` salah/absen → 400 (`Invalid current password`/`Current password required`); password < 6 → 400.
  - `PATCH` `{ username: 'admin2' }` → 200 profile username `admin2`; `POST /api/login` `admin2`/password lama → 200; token lama tidak bisa GET `/api/profile` (401) karena username lama tidak ada; `GET /api/profile` dengan token `admin2` → 200.
  - Rename ke username yang sudah ada → 409; field `role` tetap 400 dan role admin tidak berubah.
- Langkah TDD:
  1. Tambah test-test di `test/profileApi.test.js`; jalankan `node --test test/profileApi.test.js` → bila gagal, perbaiki `updateProfile`/`publicProfile`/`renameUser` minimal (mis. memindahkan `profiles`, hash password baru, verifikasi `currentPassword` sebelum rename).
  2. Jalankan `node --test test/profileApi.test.js test/usersApi.test.js test/authApi.test.js test/refactor.test.js` → lulus.
  3. Commit: `test(profile): cover password change and rename flows`.
- Verifikasi: `node --test test/profileApi.test.js test/usersApi.test.js test/authApi.test.js test/refactor.test.js` → semua lulus.
- Acceptance: AC-6, AC-9.
- Dependency: T2

### T4 — Verifikasi penuh dan dokumentasi singkat
- File: `README.md`, `public/openapi.json`, `test/openapiDocs.test.js`.
- Dependency: T3
- Interface:
  - `public/openapi.json`: tambah `components.schemas.Profile` (`username`, `role`, `displayName`, `email`), `ProfileUpdate` (`username`, `displayName`, `email`, `currentPassword`, `password` writeOnly), path `/api/profile` GET/PATCH dengan `security: [{ bearerAuth: [] }]`, respons 200 `{ profile }`, 400, 401, 405, 409.
  - `README.md`: tambahkan bagian singkat API Profile (endpoint, Bearer, field, error utama).
- Langkah TDD:
  1. Tambah assertion spec di `test/openapiDocs.test.js`: `spec.paths['/api/profile'].get/patch` ada, security bearer, schema Profile tidak memuat password, respons 401/409 ada; jalankan `node --test test/openapiDocs.test.js` → gagal.
  2. Update `public/openapi.json` dan `README.md`; jalankan `node --test test/openapiDocs.test.js` → lulus.
  3. Jalankan `npm test` → `fail 0`; `.venv/bin/pytest -q` → semua lulus (tidak terdampak); cek `git diff --stat` hanya file scope.
  4. Commit: `docs(profile): document profile API and update OpenAPI spec`.
- Verifikasi: `npm test` → seluruh test Node lulus (`fail 0`); `.venv/bin/pytest -q` → 0 gagal; verifikasi manual opsional `curl -H "Authorization: Bearer <token>" http://127.0.0.1:<port>/api/profile` → 200.
- Acceptance: AC-10.
- Dependency: T3

## Definisi selesai
- AC-1 `GET /api/profile` dan `PATCH /api/profile` tanpa Bearer/invalid Bearer → 401.
- AC-2 `validateProfileFields` menolak field invalid/`role`/password tanpa `currentPassword` dengan error 400 yang jelas; menormalkan `displayName` trim dan `email` lowercase; `publicProfile` tidak memuat hash/password.
- AC-3 `GET /api/profile` dengan token valid → 200 `{ profile: { username, role, displayName, email } }` milik token, tanpa data sensitif.
- AC-4 `PATCH /api/profile` field valid (`displayName`, `email`, `username`) → 200; perubahan terlihat di GET berikutnya.
- AC-5 `PATCH /api/profile` dengan `role`/field invalid/JSON rusak → 400; username sudah dipakai user lain → 409; method selain GET/PATCH → 405; `/api/profile/x` → 404.
- AC-6 Ganti password lewat PATCH wajib `currentPassword` benar; password lama tidak bisa login, password baru bisa login; hash baru tersimpan (plaintext tidak tersimpan).
- AC-7 Profil hanya untuk pemilik token; tidak ada endpoint profil user lain; `/api/me` dan `/api/users` existing tidak berubah perilakunya.
- AC-8 Rename username memindahkan `USERS`, `roles`, `profiles` dan tidak meninggalkan username lama; token lama ditolak 401 setelah rename; username baru bisa login dan mengakses profil.
- AC-9 Test baru `test/profileApi.test.js` dan `test/profileUnit.test.js` lulus; test existing users/auth/refactor lulus.
- AC-10 `npm test` `fail 0`; `.venv/bin/pytest -q` lulus; `public/openapi.json` memuat `/api/profile` GET/PATCH dan README memuat cara pakai; tidak ada dependency baru.

## Bukti
- Output `npm test` (ringkasan tests/pass/fail).
- Output `.venv/bin/pytest -q` (ringkasan passed/failed).
- Diff per task dan hash commit tiap task.
- Verifikasi manual opsional: login `admin`/`admin123` → `GET /api/profile` 200; `PATCH /api/profile` `{ "displayName": "Administrator" }` → 200; `GET /api/profile` tidak memuat hash password.

## Metadata
- status: todo
- project: zeus-e2e-sandbox
- owner: hercules
- ticket: -
- mulai: 2026-12-26
- target: 2026-12-26
- mr: -
