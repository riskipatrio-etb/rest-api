# User CRUD — Design

## Tujuan
Tambah CRUD user (`/users`) yang konsisten dengan pola Clean Architecture repo (domain/usecase/adapter memory) dan dipakai oleh `AuthService` (login/token).

## Lingkup
- `domain.User`: tambah `ID`, field `PasswordHash` ada; validasi `NewUser` (username wajib, password wajib, panjang).
- `domain.UserRepository`: `Get(username)`, `List()`, `Save(User)`, `Delete(username)`; tambah error domain (`ErrUserExists`, `ErrUsernameBlank`, dst.).
- `usecase.UserService`: List, Get, Create, Update, Delete. Reuse `newID()`.
- `adapter/httpapi`: `GET/POST /users`, `GET/PUT/DELETE /users/{username}`; JSON tanpa `password_hash`; password sebagai input saja.
- `adapter/memory.UserRepo`: mutex + map key lowercase username; seed `admin` tetap ada; tambah `List/Save/Delete`.
- Wiring `cmd/api/main.go`.
- Test handler `TestUsersCRUD` + auth tetap jalan.

## Di luar lingkup
- Persistensi DB, hashing argon2/bcrypt, RBAC/role, pagination, reset password/email, endpoint self-registration publik.

## Desain
- Key user = lowercase username (konsisten `AuthService`).
- Proteksi route `/users`: **terbuka** (sama seperti `/items`) atau wajib auth? → pertanyaan terbuka.
- Create: 201, conflict username → 409; validasi → 422.
- Update: partial (username tidak bisa diubah; password opsional).
- Delete: 204, tidak ada → 404; cegah hapus diri sendiri? → pertanyaan terbuka.
- Password disimpan plaintext di memory repo (ponytail, sama seperti sekarang).

## Error
- 404 user tidak ada, 409 duplikat, 422 payload/validasi salah, 500 default.
- `writeDomainError` diperluas untuk error user.

## Cara test
`go test ./...`; assert CRUD happy path, blank username 422, duplikat 409, get/delete missing 404, login tetap jalan setelah create/update password.

## Asumsi
- Auth existing pakai `domain.UserRepository.Get`, perubahan interface harus diupdate di memory repo dan mock test.
- `/users` tidak terkait item.

## Pertanyaan terbuka
1. `/users` perlu proteksi Basic/Bearer (admin-only) atau terbuka seperti `/items`?
2. Password boleh diupdate lewat PUT? Hashing required atau plaintext dulu (selaras repo)?
3. Username immutable atau bisa rename?
4. Admin boleh hapus dirinya sendiri / user terakhir?
