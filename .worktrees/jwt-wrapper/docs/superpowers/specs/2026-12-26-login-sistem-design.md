# Desain: Login Sistem

## Tujuan
Menyediakan alur "login sistem" yang bisa dipakai pengguna dari browser untuk masuk dan memakai API/GraphQL yang sudah terautentikasi.

Konteks repo: backend autentikasi **sudah ada**:
- `src/backend/auth.js` — `hashPassword` (scrypt), `authenticate`, `login`, `generateToken` (HMAC-SHA256 `username:timestamp:sig`), `validateToken` (TTL 24 jam, secret `AUTH_SECRET`).
- `src/backend/middleware/auth.js` — `ensureAuthenticated` (Bearer + Basic), `requireBearer`, `requireAdmin`.
- `src/backend/routes/auth.js` — `POST /api/login` → `{ token }`, `GET /api/me` → `{ user }`.
- `src/backend/routes/users.js` — CRUD user (admin only, Bearer).
- User default `admin` di `src/backend/repositories/memory.js` (hash scrypt).

Yang belum ada: halaman/entry UI login di browser. `public/index.html` hanya Swagger UI, `public/graphql.html` belum punya form login.

## Lingkup
- Halaman login statis `public/login.html` (HTML + JS inline, tanpa dependency baru):
  form `username` + `password` → `POST /api/login` → simpan token (sessionStorage) → redirect ke halaman tujuan (`/` atau `/graphql`) atau tampilkan pesan error.
- Tampilkan status login di halaman: `GET /api/me` dengan Bearer token; tombol logout (hapus token).
- Daftarkan route statis `GET /login` (dan `/public/login.html`) di `src/backend/server.js`.
- Sertakan header `Authorization: Bearer` otomatis? Tidak — cukup helper kecil `src/frontend/authClient.js` (opsional, 1 fungsi `loginRequest`, `getToken`, `logout`) bila dibutuhkan halaman lain; rekomendasi: inline dulu di `login.html` (YAGNI).
- Test `test/loginPage.test.js`: halaman tersaji 200, form & endpoint benar, alur sukses/gagal pakai server in-process (Node test + fetch).

## Di Luar Lingkup
- Refresh token, logout server-side/blacklist token, remember-me/cookie, rate limiting, CSRF.
- Registrasi/self-signup, reset password, OAuth/SSO.
- Perubahan skema token, persistensi user ke DB, perubahan API `POST /api/login`.
- Login untuk FastAPI Python (`src/api`) — belum ada auth di sana.
- Proteksi halaman statis (Swagger/GraphQL) di level server; token tetap opsional di halaman.

## Pendekatan
A. **Halaman login statis tipis memakai API existing** (rekomendasi): paling kecil, 1 file HTML + 1 route + 1 test. Tidak menyentuh backend auth yang sudah teruji.
B. Tambah endpoint `POST /api/logout` + cookie HttpOnly + middleware proteksi halaman. Lebih "lengkap", tapi menambah state server (blacklist/cookie) dan mengubah backend yang sudah stabil → tidak YAGNI sekarang.
C. Implementasi auth di FastAPI Python. Duplikasi sistem yang sudah ada di Node → ditolak.

## Desain (A)
- `public/login.html`:
  - `<form id="login-form">` dengan input `username`, `password`, tombol submit, area pesan (`role="status"` / `aria-live`).
  - Submit handler: `fetch('/api/login', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({username,password}) })`.
  - 200 → `sessionStorage.setItem('token', body.token)` → redirect `location.assign('/')` (Swagger) atau `next` query param yang di-whitelist ke path lokal (`/` atau `/graphql`).
  - 401/400/error jaringan → tampilkan pesan `Invalid credentials` / pesan error yang jelas, tombol tetap bisa dipakai.
  - Saat load: jika ada token, panggil `GET /api/me`; valid → tampilkan "Login sebagai `<username>`" + tombol logout; invalid/expired → hapus token dan tampilkan form.
- `src/backend/server.js`: tambah `'/login'` dan `'/public/login.html'` di `staticFiles` → `public/login.html`.
- Tanpa dependency baru, tanpa modul JS tambahan.

## Penanganan Error
- Field kosong: cegah submit di klien (pesan "Username dan password wajib diisi"), server tetap mengembalikan 401 `Invalid credentials`.
- 401: tampilkan "Username atau password salah".
- 400 (JSON rusak): tampilkan "Permintaan tidak valid".
- Gagal jaringan/timeout: tampilkan "Tidak dapat terhubung ke server".
- Token expired/invalid di `/api/me`: hapus dari `sessionStorage`, tampilkan form login.
- Server tetap sumber kebenaran validasi; halaman tidak menyimpan password.

## Cara Test
- `npm test` (suite Node existing + `test/loginPage.test.js`):
  - `GET /login` → 200, `Content-Type: text/html`, memuat form `username`/`password` dan `fetch('/api/login'`.
  - `POST /api/login` dengan `admin`/`admin123` via server in-process → 200 token; dipakai `GET /api/me` → 200 `{ user: { username: 'admin' } }` (memastikan alur end-to-end API).
  - Kredensial salah → 401 (sudah ada di `test/authApi.test.js`).
- Verifikasi manual: jalankan server Node, buka `/login`, login `admin`/`admin123`, lihat status `/api/me`, logout.
- `.venv/bin/pytest -q` tidak terdampak.

## Asumsi
- "Login sistem" berarti UI/flow login browser untuk backend Node existing.
- Kredensial default `admin`/`admin123` hanya untuk development/test (dari seed memory).
- Menyimpan token di `sessionStorage` dapat diterima untuk sandbox/dev (bukan produksi; XSS risk dicatat).

## Pertanyaan Terbuka
1. Apakah "login sistem" yang dimaksud memang halaman/flow login browser di atas, atau perlu fitur tambahan seperti logout server-side, cookie HttpOnly, atau rate limiting? (rekomendasi: halaman statis tipis dulu)
2. Setelah login, redirect default ke Swagger `/` atau ke `/graphql`? (rekomendasi: `/` dengan `next` whitelist)
3. Apakah perlu proteksi halaman/Swagger agar wajib login? (rekomendasi: tidak di iterasi ini; Swagger bisa dipanggil manual dengan token)
4. Apakah login juga harus disediakan di FastAPI Python `src/api`, atau cukup Node backend existing? (rekomendasi: cukup Node dulu)
