# Desain: API Profile

## Tujuan
Menyediakan endpoint profil user yang sedang login (baca & ubah data profil sendiri), melanjutkan pekerjaan API yang sudah ada.

Konteks repo:
- Node (`src/backend`): auth lengkap — `POST /api/login`, `GET /api/me` → `{ user }`, CRUD `/api/users` admin-only (`requireBearer` + `requireAdmin`). User di `repositories/memory.js` (seed `admin`), field divalidasi `validation.js` (`validateUserFields`), ada `renameUser`/`deleteUser` di `usecases/users.js`.
- FastAPI (`src/api`): hanya resource `Item` (domain/application/infrastructure/presentation), belum ada auth maupun user.

Belum ada: endpoint profil mandiri (non-admin) untuk melihat dan mengubah profil sendiri (mis. displayName/email/password), di backend mana pun.

## Lingkup
- Satu pasang endpoint profil untuk user terautentikasi (Bearer): baca profil + update field profil yang diizinkan.
- Validasi input, penanganan error, dan test sesuai pola backend terpilih.
- Tanpa dependency baru.

## Di Luar Lingkup
- Upload avatar/gambar, profil publik user lain, social links.
- Refresh token, ganti mekanisme auth, persistensi DB, rate limiting.
- CRUD admin `/api/users` (sudah ada), perubahan `/api/me`.

## Pendekatan
A. **Tambah di backend Node existing** (rekomendasi): auth, user store, validasi, dan pola route sudah ada; cukup 1 route + 1 usecase + test. Paling kecil.
B. Tambah di FastAPI (`src/api`): perlu bikin auth/user store dulu (belum ada) → scope membesar.
C. Endpoint `PATCH /api/me` saja tanpa `GET` (pakai `/api/me` existing) → paling minim, tapi perlu cek apakah "profile" berarti data tambahan di luar `{ username }`.

## Desain (A)
- `GET /api/profile` (Bearer) → `{ profile: { username, ...field tambahan } }` untuk user pemilik token.
- `PATCH /api/profile` (Bearer) → update field yang diizinkan (mis. `displayName`, `email`, ganti `password` dengan konfirmasi `currentPassword`); field kosong/invalid → 400; tidak boleh ubah role/username ke yang sudah ada → 409.
- Reuse `ensureAuthenticated`/`requireBearer`, `validateUserFields`, usecase users. Tambah field profil di memory store bila perlu.
- Route didaftarkan di `src/backend/server.js`, handler di `src/backend/routes/profile.js`.

## Penanganan Error
- Tanpa/invalid token → 401 (dari middleware existing).
- JSON rusak / field tidak valid → 400 dengan pesan jelas.
- Konflik (mis. email/username sudah dipakai) → 409.
- Method lain → 405.
- Field sensitif (hash password) tidak pernah dikembalikan.

## Cara Test
- `test/profileApi.test.js` (Node test, server in-process + fetch): 401 tanpa token, 200 GET dengan token valid, 200 PATCH field valid, 400 field invalid, 409 konflik, respons tidak memuat password hash.
- `npm test` lulus; `.venv/bin/pytest -q` tidak terdampak.
- Verifikasi manual: login `admin`/`admin123` → `GET`/`PATCH /api/profile` dengan Bearer.

## Asumsi
- "API profile" = profil user yang sedang login di backend yang sudah punya auth (Node).
- Field profil awal: `username` + minimal satu field tambahan (`displayName` atau `email`).
- Auth memakai token existing (HMAC Bearer, TTL 24 jam).

## Pertanyaan Terbuka
1. Backend target: Node (`src/backend`, sudah ada auth/user) atau FastAPI (`src/api`, belum ada auth)? (rekomendasi: Node)
2. Field profil apa saja yang dibutuhkan: cukup `username` (pakai `/api/me`), tambah `displayName`/`email`, dan apakah ganti password termasuk? (rekomendasi: `username` + `displayName`, ganti password terpisah)
3. Apakah perlu `GET /api/profile` baru, atau cukup `PATCH /api/profile` sementara baca pakai `GET /api/me` existing? (rekomendasi: sediakan keduanya agar konsisten)
4. Apakah profil publik user lain (mis. `GET /api/users/{username}/profile`) termasuk scope? (rekomendasi: tidak)
5. Siapa yang boleh mengubah profil: semua user terautentikasi untuk dirinya sendiri saja, atau admin untuk user lain juga? (rekomendasi: diri sendiri saja)
