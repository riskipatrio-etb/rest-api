# rest-api

Go REST API, Clean Architecture (Uncle Bob).

```
internal/domain   entities + repository interfaces (no framework)
internal/usecase  application use cases
internal/adapter  external interfaces: memory repos, HTTP handlers
cmd/api           wiring + entrypoint
```

Run:

```bash
go run ./cmd/api          # ADDR=:8000 default, AUTH_SECRET optional
go test ./...
```

Endpoints: `GET /health`, `POST /api/login`, `GET /api/me` (Bearer/Basic), CRUD `/items`. Docs paths (`/`, `/docs`, `/redoc`, `/openapi.json`) require Basic/Bearer. Dev creds `admin` / `admin123`.
