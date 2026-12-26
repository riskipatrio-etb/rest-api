# Plan: Wrapper JWT

## Goal
Satu modul `src/backend/jwt.js` (sign/verify JWT HS256) yang dipakai `src/backend/auth.js`, sehingga `generateToken`/`validateToken` menghasilkan format JWT standar tanpa menduplikasi config secret/algorithm/TTL.

## Architecture
- `src/backend/jwt.js` (modul infrastruktur auth): config via env (`JWT_SECRET`, `JWT_ALGORITHM`, `JWT_TTL_SECONDS`), `signToken`, `verifyToken`, `getConfig`. Memakai `jsonwebtoken` (v9) untuk kriptografi/klaim standar; validasi input & pembatasan `alg` ada di wrapper.
- `src/backend/auth.js`: `generateToken(username, timestamp=Date.now())` → `signToken({ sub: username, iat: Math.floor(timestamp/1000) })` (TTL tetap 86400 dtk); `validateToken(token)` → payload valid + `iat` tidak di masa depan + user ada di `USERS` → username lowercase; else `null`. Hapus `sign`/`hasValidShape`/`safeEqual`/`isFresh`/`AUTH_SECRET` yang tak terpakai. `USERS`, `hashPassword`, `authenticate`, `login`, `verifyPassword` tetap.
- `src/backend/middleware/auth.js`, `routes/auth.js` tidak diubah; bentuk response `{ token }` dan status 401 existing tetap.
- Format token berubah (segmen JWT) → test yang mengunci format lama diperbarui, bukan perilaku middleware.

## Tech Stack
Node.js v26 (`node:test`), `jsonwebtoken@^9` (baru), ESM (`"type":"module"`).

## Global Constraints
- Tidak menyentuh `src/api/**`, frontend, repository, route, middleware.
- Tidak ada koneksi/IO saat import; config dibaca saat fungsi dipanggil sehingga perubahan env terlihat di test.
- `verifyToken` tidak pernah throw untuk input apa pun (selalu `null`); `signToken` melempar `TypeError` untuk payload non-object (null/array/primitive) dan `Error` untuk config/ttl invalid.
- `JWT_SECRET`: `undefined` → fallback acak per proses (dicatat `ponytail:`); string kosong/whitespace → `Error` saat config dipakai.
- `JWT_ALGORITHM`: default `HS256`; selain `HS256` → `Error`.
- `JWT_TTL_SECONDS` (env, selalu string): default `86400`; harus `/^\d+$/` dan `Number(...) > 0` → else `Error`. Parameter `ttlSeconds` API harus number integer non-bool `> 0` → else `Error`.
- `jsonwebtoken` dipanggil dengan `algorithms: ['HS256']` saat verify; tolak `none`/alg lain.
- Verifikasi tiap task: `npm test`.

## Review Focus
- `getConfig()` → `{ secret, algorithm: 'HS256', ttlSeconds }`; baca env tiap panggilan; fallback secret acak modul-level (satu nilai selama proses).
- `signToken(payload, { ttlSeconds } = {})` — payload object non-array non-null; `ttlSeconds` bila diberikan integer non-bool `> 0`; hasil `jsonwebtoken.sign(payload, secret, { algorithm, expiresIn: ttl })`; klaim payload tidak dimodifikasi; `iat` payload dihormati (`generateToken` backdate).
- `verifyToken(token)` — token string non-kosong → `jsonwebtoken.verify(token, secret, { algorithms: ['HS256'] })`; hasil harus object non-null non-array dengan `exp` number (token tanpa `exp` → `null`); semua error/expired/salah signature/format → `null`.
- `auth.validateToken` — `sub` string ada di `USERS` (lowercase) dan `iat` number dengan `iat*1000 <= Date.now()` → return lowercase; selain itu `null`. Token user `ghost` (tak ada di `USERS`) → `null`.
- Test expired: pakai `jsonwebtoken.sign` langsung dengan secret env dan `exp` lampau, karena `signToken` menolak ttl non-positif.
- `test/auth.test.js`: perbarui test format (47–51, 112) dan token manipulasi (54–60, 81–99) agar menyerang JWT (ubah payload/signature, token rusak, future iat, user ghost, expired via timestamp lampau). Test middleware/route existing harus lulus tanpa perubahan.

## Tujuan
`auth.js` memakai JWT standar melalui satu wrapper; `POST /api/login` mengeluarkan JWT yang diterima `validateToken`, `requireBearer`, `ensureAuthenticated`. Hasil: `import { signToken, verifyToken, getConfig } from './jwt.js'` siap dipakai modul lain.

## Lingkup
- In:
  - `package.json` + `package-lock.json`: tambah `jsonwebtoken@^9` via `npm install jsonwebtoken@^9`.
  - `src/backend/jwt.js`: `DEFAULT_TTL_SECONDS`, `getConfig()`, `signToken(payload, { ttlSeconds } = {})`, `verifyToken(token)`.
  - `src/backend/auth.js`: delegasi `generateToken`/`validateToken`, hapus kode HMAC custom.
  - `test/jwt.test.js`: test baru.
  - `test/auth.test.js`: penyesuaian format JWT.
- Out:
  - Refresh token, revocation/blacklist, key rotation/JWKS, RS256/ES256, JWE, OAuth/SSO, perubahan response login, Python/FastAPI.

## Keputusan menunggu
- Q1 Target Node.js backend `src/backend` (disetujui).
- Q2 Library `jsonwebtoken` npm (pendekatan A, disetujui).
- Q3 Delegasi `generateToken`/`validateToken` di `auth.js` ke wrapper (disetujui).
- Q4 Env `JWT_SECRET`, `JWT_ALGORITHM=HS256`, `JWT_TTL_SECONDS=86400`; `AUTH_SECRET` tidak lagi dipakai (disetujui).
- Q5 Out of scope refresh/revocation/RS256 (disetujui).
- Q6 Pernyataan "test auth existing lulus tanpa perubahan perilaku": format token di test lama wajib disesuaikan karena JWT 3 segmen; perilaku (valid/expired/forged/ghost/future/401) dipertahankan.

## Task

### T1 — Tambah dependency `jsonwebtoken`
- File: `package.json`, `package-lock.json`.
- Interface: n/a.
- Dependency: -
- Langkah TDD:
  1. Gagal: `node -e "import('jsonwebtoken')"` → `ERR_MODULE_NOT_FOUND`.
  2. Jalankan `npm install jsonwebtoken@^9`.
  3. Jalankan `node -e "import('jsonwebtoken').then(m=>console.log(m.default.sign({a:1},'s')))"` → cetak JWT 3 segmen.
  4. Commit: `chore: add jsonwebtoken dependency`.
- Verifikasi: perintah langkah 3 exit 0; `npm test` → semua test existing lulus (sebelum perubahan kode).
- Acceptance: `jsonwebtoken` di dependencies `^9`; `node_modules/jsonwebtoken` terpasang; `package-lock.json` diperbarui.

### T2 — Implementasi `jwt.js` + `test/jwt.test.js`
- File: `src/backend/jwt.js`, `test/jwt.test.js`.
- Interface:
  - `DEFAULT_TTL_SECONDS = 86400`
  - `getConfig() -> { secret: string, algorithm: 'HS256', ttlSeconds: number }` — `JWT_SECRET` `undefined` → fallback acak per proses; kosong/whitespace → `Error`; `JWT_ALGORITHM` default `HS256`, selain itu `Error`; `JWT_TTL_SECONDS` default `86400`, harus `typeof === 'number' && Number.isInteger && > 0` → else `Error`.
  - `signToken(payload, { ttlSeconds } = {}) -> string` — payload wajib object non-null non-array → else `TypeError`; `ttlSeconds` bila tidak undefined harus number integer non-bool `> 0` → else `Error`; `jsonwebtoken.sign(payload, secret, { algorithm: 'HS256', expiresIn: ttl })` dengan `ttl = ttlSeconds ?? config.ttlSeconds`.
  - `verifyToken(token) -> object | null` — non-string/kosong → `null`; `jsonwebtoken.verify(token, secret, { algorithms: ['HS256'] })`; hasil object non-null non-array dengan `exp` number → return; semua exception/kondisi lain → `null`.
- Dependency: T1.
- Langkah TDD:
  1. Tulis `test/jwt.test.js` gagal (modul belum ada):
     - helper `withEnv`/`beforeEach` restore `JWT_SECRET`, `JWT_ALGORITHM`, `JWT_TTL_SECONDS`; set `JWT_SECRET='test-secret'`.
     - `getConfig`: default (`algorithm HS256`, `ttlSeconds 86400`, secret string acak saat env unset, sama antar panggilan); env override valid; `JWT_SECRET='   '` → `Error`; `JWT_ALGORITHM='none'|'RS256'|'hs256'` → `Error`; `JWT_TTL_SECONDS='0'|'-1'|'abc'|'true'|'1.5'` → `Error`; `JWT_TTL_SECONDS='60'` → `60`; `JWT_SECRET` env dipakai (getConfig().secret === 'test-secret').
     - `signToken`/`verifyToken`: roundtrip `{ sub: 'admin', role: 'x' }` → payload.role & sub cocok, ada `iat`/`exp`, string 3 segmen base64url; dua instance/env sama saling verify (import ulang tidak perlu; cukup getConfig pakai env); secret beda → `verifyToken` `null`; signature diubah → `null`; payload diubah (base64url) → `null`; `alg: none` buat manual (header `{"alg":"none","typ":"JWT"}` + payload + `.`) → `null`; `alg` HS384 dengan secret sama ditandatangani `jsonwebtoken.sign(..., {algorithm:'HS384'})` → `null`; token acak/rusak/`''`/`null`/`123`/`{}` → `null`; expired (`jsonwebtoken.sign({sub:'a',exp:past}, secret, {algorithm:'HS256'})`) → `null`; token tanpa `exp` (`jsonwebtoken.sign({sub:'a'}, secret)`) → `null`; `nbf` masa depan → `null`.
     - `signToken` invalid: payload `null`/`[]`/`'s'`/`1` → `TypeError`; `ttlSeconds` `0`/`-1`/`true`/`'10'`/`1.5` → `Error`; `ttlSeconds: 60` → `verifyToken` valid.
     - `verifyToken` tidak melempar untuk semua input aneh (`assert.doesNotThrow`).
  2. Jalankan `node --test test/jwt.test.js` → gagal `Cannot find module`.
  3. Tulis `src/backend/jwt.js` sesuai interface.
  4. Jalankan `node --test test/jwt.test.js` → semua lulus.
  5. Commit: `feat: add jwt wrapper`.
- Verifikasi: `node --test test/jwt.test.js` semua lulus; `npm test` masih lulus (auth lama belum disentuh).
- Acceptance: seluruh unit test T2 lulus tanpa server; `verifyToken` selalu `null` untuk kegagalan; alg selain HS256 ditolak; `JWT_SECRET` env dipakai.

### T3 — Integrasi `auth.js` + perbarui `test/auth.test.js`
- File: `src/backend/auth.js`, `test/auth.test.js`.
- Interface:
  - `generateToken(username, timestamp = Date.now()) -> string` — `signToken({ sub: username, iat: Math.floor(timestamp / 1000) })`.
  - `validateToken(token) -> string | null` — `const payload = verifyToken(token)`; `null` bila `!payload`; `sub` string; `typeof payload.iat === 'number'` dan `payload.iat * 1000 <= Date.now()`; `USERS.has(sub.toLowerCase())` → return lowercase; else `null`.
  - Export n/a berubah: `USERS`, `hashPassword`, `authenticate`, `login`, `generateToken`, `validateToken` tetap.
- Dependency: T2.
- Langkah TDD:
  1. Ubah `test/auth.test.js` yang bergantung format lama:
     - test format (47–51) → token terdiri dari 3 segmen `split('.')`, header decode base64url berisi `alg: 'HS256'`, payload decode berisi `sub: 'admin'`, `iat` integer detik.
     - test login (112) → `typeof token === 'string'` dan 3 segmen; hapus assert `startsWith('admin:')`.
     - test manipulasi (54–60) → payload diubah (decode, ubah `sub`/`exp`, encode ulang, gabung signature asli) → `null`; signature diganti → `null`; format lama `admin:<ts>` → `null`; expired via `generateToken('admin', Date.now() - 25*60*60*1000)` → `null`.
     - test token cacat (81–99) → ganti daftar: `'a.b'`, `'a.b.c.d'`, `'..'`, `'e30.e30.e30'`, token valid + `'.x'`, string acak, `null`/`undefined`/`123`/`{}` → semua `null` tanpa throw.
     - future timestamp test tetap: `generateToken('admin', Date.now() + 60_000)` → `null` (dijamin cek `iat`).
     - test lain (`authenticate`, `validateToken` valid/lowercase/ghost) tidak diubah.
  2. Jalankan `node --test test/auth.test.js` → gagal (token lama belum JWT).
  3. Ubah `src/backend/auth.js`: import `{ signToken, verifyToken } from './jwt.js'`; delegasi `generateToken`/`validateToken`; hapus `AUTH_SECRET`, `TOKEN_TTL_MS`, `sign`, `hasValidShape`, `safeEqual`, `isFresh`.
  4. Jalankan `node --test test/auth.test.js` → lulus.
  5. Jalankan `npm test` → seluruh suite (termasuk `authApi`, `productsApi`, `usersApi`, `refactor`) lulus.
  6. Commit: `refactor: delegate auth tokens to jwt wrapper`.
- Verifikasi: `npm test` exit 0 semua lulus.
- Acceptance: token login berformat JWT; `validateToken` mengembalikan username lowercase untuk token valid, `null` untuk invalid/expired/forged/future/ghost/format lama; middleware bearer tetap 401 untuk token invalid; suite penuh hijau; tidak ada kode HMAC custom tersisa di `auth.js`.

## Definisi selesai
- `jsonwebtoken@^9` ada di `package.json`/`package-lock.json`.
- `src/backend/jwt.js` menyediakan `DEFAULT_TTL_SECONDS`, `getConfig`, `signToken`, `verifyToken`.
- `src/backend/auth.js` mendelegasikan token ke wrapper, tanpa HMAC custom dan tanpa `AUTH_SECRET`; perilaku `login`/`validateToken`/middleware dipertahankan.
- `test/jwt.test.js` baru lulus; `test/auth.test.js` disesuaikan dan lulus; `npm test` lulus penuh.
- Tidak ada perubahan pada `src/api/**`, `src/backend/middleware/**`, `src/backend/routes/**`, repository, frontend.

## Bukti
- Output `npm install jsonwebtoken@^9` (versi terpasang 9.x).
- Output `node --test test/jwt.test.js` (semua lulus).
- Output `node --test test/auth.test.js` (semua lulus).
- Output `npm test` (semua lulus).
- `git diff --stat` hanya: `package.json`, `package-lock.json`, `src/backend/jwt.js`, `src/backend/auth.js`, `test/jwt.test.js`, `test/auth.test.js`.

## Metadata
- status: todo
- project: zeus-e2e-sandbox
- owner: hercules
- ticket: -
- mulai: 2026-12-27
- target: 2026-12-27
- mr: -
