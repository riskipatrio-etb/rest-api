# Desain: Wrapper JWT

## Tujuan
Satu titik akses JWT (sign/verify) agar modul lain tidak menduplikasi konfigurasi secret/algorithm/TTL, mengikuti pola wrapper yang sudah ada (config via env, validasi input, error jelas, mudah diuji tanpa server).

Konteks repo:
- `src/backend/auth.js` sudah punya token HMAC kustom (`username:timestamp:sig`, format bukan JWT) dengan `generateToken`/`validateToken`, secret `AUTH_SECRET`. Dipakai `src/backend/middleware/auth.js`, `routes/auth.js`, test auth.
- Belum ada library atau kode JWT di repo (`node_modules` hanya `graphql`; `requirements.txt` tanpa pyjwt).
- Permintaan "bikin jwt wrapper" belum menentukan target modul (Node vs Python), library, dan cakupan.

## Lingkup
- In (usulan): wrapper JWT tipis untuk **Node.js backend** (`src/backend/jwt.js`) sebagai pengganti token kustom `auth.js`:
  - config `JWT_SECRET` (fallback acak per proses seperti `AUTH_SECRET`), `JWT_ALGORITHM` default `HS256`, `JWT_TTL_SECONDS` default `86400`.
  - `signToken(payload, ttl?) -> string`, `verifyToken(token) -> payload | null` (cek tanda tangan, `exp`, algorithm whitelist `HS256` saja, tolak `none`/alg lain).
  - Integrasi opsional minimal: `generateToken`/`validateToken` di `auth.js` mendelegasikan ke wrapper (interval tetap 24 jam, backward-compat perilaku test).
- Out: refresh token, blacklist/revocation, key rotation/JWKS, RS256/ES256, enkripsi JWE, OAuth/SSO, perubahan `POST /api/login` response shape, implementasi di FastAPI Python.

## Pendekatan
A. **`jsonwebtoken` (npm) + wrapper tipis lazy (rekomendasi)**: standar de-facto Node, sedikit kode, aman (cek `alg`, `exp`, timing-safe). Satu dependency baru; `jsonwebtoken` belum terpasang.
B. **Implementasi HS256 sendiri dengan `node:crypto`**: 0 dependency (HS256 = base64url header + payload + HMAC-SHA256, `timingSafeEqual`). Sesuai YAGNI karena payload sederhana; tapi lebih banyak kode kripto/edge-case (base64url, clock skew, `exp`/`nbf`/`iat`) untuk ditulis dan diuji.
C. **Pakai `auth.js` yang ada saja**: sudah berfungsi untuk sesi server; hanya menambah format standar JWT bila ada konsumen eksternal (layanan lain yang memverifikasi JWT). Jika tidak ada konsumen, jangan buat wrapper (YAGNI).
D. Python (`src/api`) + `pyjwt`: tidak ada auth di FastAPI saat ini → ditolak.

Rekomendasi: jika butuh format JWT standar → A; jika cukup sesi internal dan mau nol dependency → B; jika tidak ada konsumen JWT standar → C (tidak perlu kode).

## Desain (A/B)
- `src/backend/jwt.js`:
  - `getConfig()`: baca `JWT_SECRET`, `JWT_ALGORITHM` (hanya `HS256`), `JWT_TTL_SECONDS` (int positif).
  - `signToken(payload, { ttlSeconds } = {})`: payload harus object non-array; tambah `iat`/`exp`; return string JWT.
  - `verifyToken(token)`: token string non-kosong; verifikasi signature + `exp` + `alg` whitelist; return payload object atau `null` untuk semua kegagalan (invalid/expired/format salah).
  - (A) lazy `createRequire('jsonwebtoken')` atau import biasa; (B) helper `base64url` + `crypto.createHmac` + `timingSafeEqual`.
  - `auth.js`: `generateToken(username, timestamp)` → `signToken({ sub: username, iat: timestamp/1000 })`; `validateToken(token)` → payload valid + user ada di `USERS` → return username lowercase; `null` bila gagal. TTL tetap 24 jam.
- `package.json`: tambah `jsonwebtoken` hanya untuk opsi A.

## Penanganan Error
- `JWT_SECRET` kosong/tidak ada → default acak per proses (sama seperti `AUTH_SECRET`), catat `ponytail:`; bila diset tapi kosong/whitespace → `Error` saat config dipakai (bukan saat import).
- `JWT_ALGORITHM` selain `HS256` → `Error` (cegah alg confusion).
- `JWT_TTL_SECONDS` bukan int positif (mis. `0`, `-1`, `abc`, `true`) → `Error`.
- Payload bukan object / token bukan string → `null`/`TypeError` sesuai; `verifyToken` tidak pernah throw untuk token asing (selalu `null`).
- Token expired/`nbf` di masa depan/signature salah/format salah → `verifyToken` `null`; middleware meneruskan 401 existing.

## Cara Test
- `test/jwt.test.js` (node:test): sign→verify roundtrip payload & `sub`; expired token (`ttlSeconds: -1` atau clock) → `null`; signature diubah/secret beda → `null`; `alg: none`/token rusak/acak `null`; payload non-object ditolak; TTL/algorithm invalid → error; `JWT_SECRET` env dipakai & token antar-instance valid.
- `test/auth.test.js` existing tetap lulus tanpa perubahan perilaku (format internal boleh berubah).
- Verifikasi: `npm test`.

## Asumsi
- Target Node.js backend (`src/backend`), bukan FastAPI.
- Tujuan memakai format JWT standar memungkinkan konsumen eksternal/klaim standar (`sub`, `exp`, `iat`).
- Tidak ada kebutuhan multi-algorithm/refresh saat ini.

## Pertanyaan Terbuka
1. Target modul: Node.js backend (`src/backend`) atau FastAPI Python (`src/api/infrastructure`)? (rekomendasi: Node.js, karena auth & middleware sudah ada di sana)
2. Apakah memang perlu format JWT standar (mis. untuk konsumen/layanan lain), atau cukup token HMAC existing di `auth.js`? (rekomendasi: skor kelayakan — kalau tidak ada konsumen eksternal, JANGAN menambah wrapper)
3. Dependency: `jsonwebtoken` npm vs HS256 sendiri pakai `node:crypto`? (rekomendasi: `jsonwebtoken` jika format standar dipakai; HS256 manual jika ingin 0 dependency)
4. Ganti total token existing di `auth.js` (login mengeluarkan JWT) atau wrapper berdiri sendiri tanpa menyentuh auth? (rekomendasi: delegasikan `generateToken`/`validateToken` agar satu format)
5. Perlu refresh token/revocation/key rotation/RS256? (rekomendasi: tidak, out of scope)
6. Nama env `JWT_SECRET`/`JWT_ALGORITHM`/`JWT_TTL_SECONDS` dan default TTL 86400 detik — sesuai? (rekomendasi: ya)
