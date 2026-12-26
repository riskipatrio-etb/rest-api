# ZEUS E2E Sandbox

Small Node.js sandbox project used for ZEUS workspace workflow E2E tests.

Structure:
- `src/backend/domain/greeting.js` — business rule sapaan: konfigurasi waktu dan `greetingTextFor` (fallback `DEFAULT_GREETING`)
- `src/backend/greeting.js` — facade publik `formatGreeting`, menyusun hasil dari domain
- `src/frontend/greetingVariants.js` — domain aturan varian greeting frontend
- `src/frontend/render.js` — entrypoint/presenter render HTML greeting card
- `test/backend.test.js` — backend tests
- `test/frontend.test.js` — frontend tests
- Run tests: `npm test`

## FastAPI REST API (Python)

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/pytest -q
.venv/bin/uvicorn src.api.main:app --reload
```

Endpoints: `GET /health`, `GET /items`, `POST /items`, `GET /items/{id}`, `PUT /items/{id}`, `DELETE /items/{id}`.

Structure: `src/api/domain` (entity + repository protocol), `src/api/application` (use case), `src/api/infrastructure` (in-memory repo), `src/api/presentation` (FastAPI schema/route/error handler), `src/api/main.py` (wiring).
