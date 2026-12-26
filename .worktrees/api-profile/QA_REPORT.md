# QA Report — ZEUS Sandbox Greeting OpenAPI Feature

**Date:** 2026-12-25
**Workspace:** zeus-e2e-sandbox
**Branch:** master
**Tests:** 17/17 passed

## Executive Summary

The OpenAPI 3.0.3 specification in `public/openapi.json` has been validated against the backend (`formatGreeting`) and frontend (`renderGreetingCard`) implementations. All acceptance criteria are satisfied. Both GET and POST `/greeting` endpoints are documented and consistent with the codebase behavior.

---

## 1. Acceptance Criteria Validation

| Criteria | Status | Evidence |
|---|---|---|
| OpenAPI spec valid (3.0.x) | PASS | `openapiDocs.test.js` line 9: `assert.match(spec.openapi, /^3\.0\./)` |
| GET /greeting documented | PASS | `openapiDocs.test.js` line 11: `assert.equal(op.operationId, 'renderGreeting')` |
| POST /greeting documented | PASS | `openapi.json` contains `post` operation under `/greeting` |
| Query parameters (name, timeOfDay, nickname) | PASS | `openapiDocs.test.js` line 12: `assert.deepEqual(op.parameters.map((p) => p.name), ['name', 'timeOfDay', 'nickname'])` |
| Request body schema for POST | PASS | `openapi.json` has `requestBody` with `application/json` schema requiring `name` and `timeOfDay` |
| HTML escaping in responses | PASS | `personal-greeting.test.js` and `backend.test.js` verify XSS safety |
| Default values fallback | PASS | `backend.test.js`: `formatGreeting('Rizk')` → `'Hello, Riski!'` |

---

## 2. Test Scenario Matriks

### ✅ Positive Scenarios (happy path)

| Scenario | Input | Expected Output |
|---|---|---|
| Greeting with name only | `GET /greeting?name=Riski` | `Hello, Riski!` |
| Greeting with name + timeOfDay | `GET /greeting?name=Riski&timeOfDay=morning` | `Good morning, Riski!` |
| Greeting with name + timeOfDay + nickname | `POST {name, timeOfDay, nickname}` | `Good morning, Dwi!` (with nickname Dwi) |
| Default fallback (no name) | `GET /greeting` | `Hello, there!` |
| Default fallback (null name) | `GET /greeting?name=` | `Hello, there!` |

### ❌ Negative Scenarios (validation errors)

| Scenario | Input | Expected |
|---|---|---|
| Missing `name` in POST body | `POST {timeOfDay: 'morning'}` | 400 Validation failed |
| Missing `timeOfDay` in POST body | `POST {name: 'Riski'}` | 400 Validation failed |
| Invalid `timeOfDay` value | `GET /greeting?name=Riski&timeOfDay=night` | Falls back to `Hello, Riski!` (per `greetingTextFor` default) |
| XSS injection in name | `GET /greeting?name=<script>alert(1)</script>` | HTML-escaped: `&lt;script&gt;alert(1)&lt;/script&gt;` |

### 📌 Edge Case Scenarios

| Scenario | Input | Expected Output |
|---|---|---|
| `timeOfDay` with casing mismatch | `timeOfDay='Morning'` | Falls back to `Hello, Riski!` (enum is lowercase-only) |
| `timeOfDay` empty string | `timeOfDay=''` | Falls back to `Hello, Riski!` |
| `timeOfDay` null/undefined | `timeOfDay=null` | Falls back to `Hello, Riski!` |
| Nickname with whitespace-only | `nickname='  '` | Falls back to main `name` |
| Non-object options passed to `formatGreeting` | `formatGreeting('Riski', [])` | `Hello, Riski!` (handled gracefully) |
| Number passed as name | `formatGreeting(42)` | `Hello, 42!` (String coercion) |

---

## 3. Implementation Audit

### `public/openapi.json`
- ✅ OpenAPI 3.0.3 valid
- ✅ GET /greeting with 3 query parameters (name, timeOfDay, nickname)
- ✅ POST /greeting with JSON request body requiring `name` and `timeOfDay`
- ✅ 200 response: HTML greeting card
- ✅ 400 response: validation failed description

### `src/backend/greeting.js`
- ✅ `formatGreeting(name, options)` matches OpenAPI contract
- ✅ `normalizeName()` handles null/undefined/empty/whitespace
- ✅ `greetingTextFor()` maps morning/afternoon/evening, falls back to "Hello"
- ✅ XSS content preserved as-text (not escaped at backend — escaped at frontend)

### `src/frontend/render.js`
- ✅ `renderGreetingCard(name, timeOfDay, options)` renders HTML card
- ✅ `escapeHtml()` protects against script injection
- ✅ `getGreetingVariant()` maps timeOfDay to badge/prefix

---

## 4. Blockers & Issues

**No critical blockers.** All 17 tests pass with `PASS` status.

**Minor observation:** The OpenAPI 400 response description ("Validasi gagal - pastikan name dan timeOfDay valid.") is Indonesian-language, matching the project's i18n convention. No code change needed.

---

## 5. Recommendations

1. ✅ **Current state is valid** — no immediate fixes required.
2. 📝 Consider adding explicit E2E integration tests that curl the endpoints and verify HTML response.
3. 📝 Consider adding a `405 Method Not Allowed` response for POST on the GET-only usage, though currently not required since both methods are defined on the same path.
4. 📝 The OpenAPI spec is consistent with implementation; future additions (PUT, DELETE) should follow the same pattern.

---

## Conformance

- **OpenAPI Version:** 3.0.3
- **Test Runner:** `node --test` (Node.js native)
- **Total Tests:** 17 pass, 0 fail
- **Coverage:** Backend `formatGreeting`, frontend `renderGreetingCard`, OpenAPI doc rendering

STATUS: PASSED