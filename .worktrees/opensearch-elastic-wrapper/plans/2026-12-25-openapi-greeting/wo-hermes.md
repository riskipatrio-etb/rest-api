# Work Order — Hermes (QA) — OpenAPI Greeting

- Task lokal: LOCAL-0001
- Sub-task: LOCAL-0004
- Plan: task lokal LOCAL-0001 (halaman Tasks ZEUS)
- Mode: `patch-first` (verifikasi read-only, ≤20 tool call)
- Owner: Hermes
- Status: Todo

## Tujuan
Verifikasi branch + SHA yang diberikan Zeus: jalankan `npm test`, periksa kesesuaian `public/openapi.json` dan `src/frontend/openapiDocs.js` dengan `formatGreeting`/`renderGreetingCard`, lalu keluarkan verdict.

## Istilah kunci
- `Blockers: 0` wajib; PASS WITH COMMENTS hanya boleh P2.
- FAIL bila: P0, `npm test` gagal, kontrak enum/parameter/respons salah, atau file di luar lingkup berubah.

## Definisi blocker
- Test merah, versi OpenAPI bukan 3.0.x, parameter/operationId tidak sesuai, escaping HTML bocor, atau perubahan di luar `public/openapi.json`, `src/frontend/openapiDocs.js`, `test/openapiDocs.test.js`.

## Review
- Satu putaran review. SHA berubah = ulang verifikasi.

## Bukti wajib
- Output `npm test`.
- Verdict: PASS / PASS WITH COMMENTS / REQUEST CHANGES + `Blockers: N`.
- `git show --stat <SHA>`.
