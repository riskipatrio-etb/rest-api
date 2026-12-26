# Work Order — Kronos (backend) — OpenAPI Greeting

- Task lokal: LOCAL-0001 (`[PLAN] OpenAPI Spec & Dokumentasi API Greeting — e2e-sandbox`)
- Sub-task: LOCAL-0002, LOCAL-0003
- Plan: task lokal LOCAL-0001 (halaman Tasks ZEUS)
- Mode: `patch-first` (≤3 file mekanis, tanpa kontrak baru, ≤20 tool call)
- Owner: Kronos
- Status: Todo

## Tujuan
Pastikan `public/openapi.json` (OpenAPI 3.0.3) dan `src/frontend/openapiDocs.js` sinkron dengan perilaku `formatGreeting` (`src/backend/greeting.js`) dan `renderGreetingCard` (`src/frontend/render.js`), serta `test/openapiDocs.test.js` lulus `npm test`.

## Istilah kunci
- `timeOfDay` enum lowercase `morning|afternoon|evening`; nilai lain → fallback `Hello`.
- `nickname` opsional; kosong/whitespace → fallback `name`.
- `name` kosong/null → `there`.
- GET & POST `/greeting`; POST wajib `name` + `timeOfDay` (400 bila tidak).
- Output 200 = HTML greeting card (escape HTML di frontend).

## Batas
- File boleh disentuh: `public/openapi.json`, `src/frontend/openapiDocs.js`, `test/openapiDocs.test.js`.
- Dilarang: ubah `src/backend/**`, `src/frontend/render.js`, `greetingVariants.js`, tiket Plane, commit/push.

## Definisi blocker
- Kegagalan `npm test`, ketidaksesuaian kontrak enum/parameter/respons vs kode, atau perubahan file di luar daftar = blocker → lapor Zeus, jangan lanjut.

## Review
- Satu putaran review oleh Hermes (lihat `wo-hermes.md`). Tidak ada review kedua kecuali ada blocker.

## Bukti wajib
- Output `npm test` (17 pass, 0 fail).
- `git status --short` menunjukkan hanya file dalam daftar yang berubah.
