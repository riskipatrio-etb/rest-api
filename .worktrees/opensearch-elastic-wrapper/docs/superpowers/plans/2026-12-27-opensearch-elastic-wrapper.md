# Plan: Wrapper OpenSearch / Elasticsearch

## Goal
Menyediakan satu modul `src/api/infrastructure/search.py` sebagai satu titik akses search engine (OpenSearch 2.x / Elastic 7.x compat) untuk backend FastAPI existing: config via env, lazy client, error diteruskan, teruji tanpa server.

## Architecture
- `src/api/infrastructure/search.py` (infrastructure; boleh import `opensearchpy`; tidak diimpor `presentation`/`domain`/`application`).
- Pola identik `storage.py`: `@dataclass(frozen=True)` config, `_client` global lazy, validasi input, error diteruskan.
- Tanpa repository/CRUD/bulk; hanya client, index, dokumen, search, ping.

## Tech Stack
Python 3.10+ (`.venv`), `opensearch-py>=2.4,<3`, pytest, FastAPI existing.

## Global Constraints
- Lazy `from opensearchpy import OpenSearch` di dalam `get_client()`; tidak ada koneksi saat import.
- `requirements.txt` pinned range (`>=2.4,<3`).
- Tidak menyentuh `main.py`, `presentation/*`, `domain/*`, `application/*`, `storage.py`, `mongo.py`, repository in-memory.
- Error `opensearchpy` (`ConnectionError`, `NotFoundError`, `TransportError`) tidak ditelan; `ping()` mengembalikan `bool` dari `client.ping()` (exception transport tetap naik).
- `get_document`/`delete_document` id tidak ada → `NotFoundError` naik.
- Tanpa placeholder; verifikasi tiap task via `.venv/bin/pytest -q`.

## Review Focus
- `get_client()` lazy, cached; `timeout=3`, `max_retries=0` agar gagal cepat; auth hanya dikirim bila username & password terisi.
- `get_search_config()` fallback default saat env kosong; URL harus `http://`/`https://` → else `ValueError`.
- Validasi index & id: non-string/kosong/whitespace → `ValueError`.
- `ensure_index` idempotent: `indices.exists` True → return; else `indices.create` dengan `mappings` bila `mapping` tidak None.
- `search(query, ...)`: `str` → `body={"query": {"query_string": {"query": query}}}`, `dict` → dipakai langsung sebagai `body`; tipe lain → `ValueError`.
- Unit test tanpa server (fake/monkeypatch); integration test `ping()` skip bila server mati.

## Tujuan
Modul lain bisa akses OpenSearch/Elasticsearch tanpa mengulang konfigurasi client. Hasil: `from src.api.infrastructure.search import get_client, ensure_index, index_document, get_document, delete_document, search, ping` siap dipakai tanpa mengubah fitur API yang ada.

## Lingkup
- In:
  - `requirements.txt`: tambah `opensearch-py>=2.4,<3`.
  - `src/api/infrastructure/search.py`: `DEFAULT_SEARCH_URL`, `DEFAULT_SEARCH_INDEX`, `SearchConfig`, `get_search_config()`, `get_client()`, `_validate_index`, `_validate_id`, `ensure_index(name, mapping=None)`, `index_document(id, doc, index=None)`, `get_document(id, index=None)`, `delete_document(id, index=None)`, `search(query, index=None, size=10, from_=0)`, `ping()`.
  - `tests/test_search.py`: unit test config + lazy client + validasi + fake client; integration test `ping()` skip bila server tidak ada.
- Out:
  - Migrasi/repository `Item` ke search engine, perubahan route/API, mapping/skema domain.
  - `bulk`, `update_document`, `delete_by_query`, ingest pipeline, reindex.
  - Auth lanjutan (IAM/role), cluster multi-node, deployment server, frontend.

## Keputusan menunggu
- Q1 Target modul Python `src/api/infrastructure` (disetujui).
- Q2 Engine: `opensearch-py`, kompatibel OpenSearch 2.x (dan sebagian Elastic 7.x) (disetujui).
- Q3 Operasi minimal `ping/ensure_index/index_document/get_document/delete_document/search`, tanpa bulk (disetujui).
- Q4 Nama modul `search.py` + env `SEARCH_*` (disetujui).
- Q5 `ping()` return `bool` dari `client.ping()`; exception transport diteruskan (disetujui).
- Q6 `get_document`/`delete_document` id hilang → `NotFoundError` naik (disetujui).
- Q7 Default `SEARCH_URL=http://localhost:9200`, `SEARCH_INDEX=zeus` (disetujui).

## Task

### T1 — Tambah dependency opensearch-py
- File: `requirements.txt`.
- Interface: n/a.
- Dependency: -
- Langkah TDD:
  1. Test gagal: `.venv/bin/python -c "import opensearchpy"` → `ModuleNotFoundError`.
  2. Tambah baris `opensearch-py>=2.4,<3` ke `requirements.txt`.
  3. Jalankan `.venv/bin/pip install -r requirements.txt`.
  4. Jalankan `.venv/bin/python -c "import opensearchpy; print(opensearchpy.__version__)"`.
  5. Commit: `chore: add opensearch-py dependency`.
- Verifikasi: perintah langkah 4 → cetak versi `2.x`; `.venv/bin/pytest -q` → semua test existing lulus.
- Acceptance: `requirements.txt` memuat `opensearch-py>=2.4,<3`; `opensearchpy` importable di `.venv`.

### T2 — Implementasi `search.py` + unit test
- File: `src/api/infrastructure/search.py`, `tests/test_search.py`.
- Interface:
  - `DEFAULT_SEARCH_URL: str = "http://localhost:9200"`, `DEFAULT_SEARCH_INDEX: str = "zeus"`
  - `@dataclass(frozen=True) class SearchConfig: url: str; username: str; password: str; index: str`
  - `get_search_config() -> SearchConfig` — baca `SEARCH_URL`, `SEARCH_USERNAME`, `SEARCH_PASSWORD`, `SEARCH_INDEX`; kosong/tidak diset → fallback default untuk URL & index; URL harus diawali `http://` atau `https://` → else `ValueError`.
  - `get_client() -> OpenSearch` — lazy import; cache `_client`; `OpenSearch(hosts=[cfg.url], http_auth=(cfg.username, cfg.password) if cfg.username and cfg.password else None, timeout=3, max_retries=0)`.
  - `_validate_index(name: str|None) -> str` — `None` → `get_search_config().index`; non-string/kosong/whitespace → `ValueError`.
  - `_validate_id(id: str) -> str` — non-string/kosong/whitespace → `ValueError`.
  - `ensure_index(name: str, mapping: dict | None = None) -> str` — validasi; `indices.exists(index=name)` True → return `name`; else `indices.create(index=name, body={"mappings": mapping} if mapping else {})`; return `name`.
  - `index_document(id: str, doc: dict, index: str | None = None) -> str` — validasi id, index; `doc` harus `dict` → else `ValueError`; `client.index(index=..., id=..., body=doc, refresh=True)`; return id.
  - `get_document(id: str, index: str | None = None) -> dict` — validasi; return `client.get(index=..., id=...)`.
  - `delete_document(id: str, index: str | None = None) -> None` — validasi; `client.delete(index=..., id=...)`.
  - `search(query: str | dict, index: str | None = None, size: int = 10, from_: int = 0) -> dict` — validasi index; `size`/`from_` int non-bool `>=0` → else `ValueError`; `str` → `{"query": {"query_string": {"query": query}}}`; `dict` dipakai langsung; tipe lain → `ValueError`; return `client.search(index=..., body=body, size=size, from_=from_)`.
  - `ping() -> bool` — `get_client().ping()`; exception diteruskan.
- Dependency: T1.
- Langkah TDD:
  1. Tulis `tests/test_search.py` yang gagal karena modul belum ada:
     - autouse fixture: `monkeypatch.setattr(search, "_client", None)` dan hapus env `SEARCH_URL`, `SEARCH_USERNAME`, `SEARCH_PASSWORD`, `SEARCH_INDEX`.
     - `test_config_defaults`: `SearchConfig(url="http://localhost:9200", username="", password="", index="zeus")`; env `""` juga fallback.
     - `test_config_env_override`: set 4 env → sesuai; `SEARCH_INDEX=" "` → fallback `"zeus"`.
     - `test_invalid_url_raises`: `SEARCH_URL="ftp://x"`, `"localhost:9200"` → `ValueError`.
     - `test_no_connection_at_import`: patch `opensearchpy.OpenSearch` raise `AssertionError` → `importlib.reload(search)` sukses.
     - `test_client_lazy_cached_with_auth`: patch `opensearchpy.OpenSearch` factory pencatat; `get_client()` 2x → 1 call; kwargs `hosts=["http://localhost:9200"]`, `http_auth=None`, `timeout=3`, `max_retries=0`; dengan env username/password → `http_auth=("u", "p")`.
     - `test_validate_index_and_id`: `""`, `"   "`, `None` (index → fallback), `123` → `ValueError`.
     - `test_ensure_index_creates_when_missing(fake)`: fake `indices.exists` False → `indices.create` dipanggil dengan `body={"mappings": {"properties": ...}}`; return nama.
     - `test_ensure_index_idempotent_when_exists(fake)`: `exists` True → `create` tidak dipanggil.
     - `test_ensure_index_without_mapping(fake)`: `mapping=None` → `body={}`.
     - `test_index_document(fake)`: fake mencatat `index/id/body/refresh=True`; return id; `doc` bukan dict → `ValueError`.
     - `test_get_document(fake)` dan error `NotFoundError` diteruskan.
     - `test_delete_document(fake)` dan error diteruskan.
     - `test_search_string_query(fake)`: body `{"query": {"query_string": {"query": "budi"}}}`, `size=10`, `from_=0`.
     - `test_search_dict_query(fake)`: dict body dipakai langsung; `size`/`from_` diteruskan.
     - `test_search_invalid(fake)`: `query` `123`/`None` → `ValueError`; `size=-1`, `from_=-1`, `size=True` → `ValueError`.
     - `test_ping_true(fake)` → `True`; `test_ping_false(fake)` → `False`; `test_ping_error_propagates(fake)` → exception naik.
     - `test_search_not_imported_by_presentation()`: scan AST `src/api/presentation/*.py` → tidak ada import `search`.
  2. Jalankan `.venv/bin/pytest -q tests/test_search.py` → gagal `ModuleNotFoundError`.
  3. Tulis `src/api/infrastructure/search.py` sesuai interface + docstring pemakaian singkat di atas modul seperti `storage.py`.
  4. Jalankan `.venv/bin/pytest -q tests/test_search.py` → semua lulus.
  5. Commit: `feat: add opensearch/elasticsearch wrapper`.
- Verifikasi: `.venv/bin/pytest -q tests/test_search.py` → semua lulus tanpa server search berjalan.
- Acceptance:
  - Semua unit test T2 lulus tanpa server (tanpa koneksi network).
  - Import module tidak memanggil `OpenSearch`.
  - Index/id/query/size invalid → `ValueError`; error `opensearchpy` tidak ditelan.
  - `.venv/bin/pytest -q` tetap lulus (termasuk `test_items.py` dan `test_storage.py`).

### T3 — Integration test ping + verifikasi penuh
- File: `tests/test_search.py` (tambahan).
- Interface: n/a (pakai `search.ping()`).
- Dependency: T2.
- Langkah TDD:
  1. Tambah `test_ping_local_server()`:
     ```python
     def test_ping_local_server() -> None:
         try:
             search.ping()  # exception transport -> skip, bukan lulus palsu
         except Exception as exc:
             pytest.skip(f"Search server tidak tersedia: {exc}")
     ```
  2. Jalankan `.venv/bin/pytest -q tests/test_search.py::test_ping_local_server` → `SKIPPED` bila server mati (`ConnectionError` dari `client.ping()`), `PASSED` bila server hidup.
  3. Jalankan `.venv/bin/pytest -q` → seluruh suite lulus.
  4. Verifikasi manual `.venv/bin/python -c "from src.api.infrastructure.search import ping; print(ping())"` → `True` bila server siap; exception bila mati (sesuai Q5).
  5. Commit: `test: add search ping integration test`.
- Verifikasi: `.venv/bin/pytest -q` exit 0; tidak ada failure/error.
- Acceptance: test integrasi skip (bukan fail) saat server search mati; lulus saat server hidup; seluruh suite existing tetap hijau.

## Definisi selesai
- `opensearch-py>=2.4,<3` ada di `requirements.txt` dan terpasang di `.venv`.
- `src/api/infrastructure/search.py` menyediakan seluruh interface T2.
- Unit test `tests/test_search.py` lulus tanpa server; integration test skip/lulus sesuai ketersediaan server.
- Tidak ada perubahan pada `main.py`, repository in-memory, `storage.py`, `mongo.py`, `presentation`, `domain`, `application`.
- `.venv/bin/pytest -q` lulus.

## Bukti
- Output `.venv/bin/pytest -q` (unit lulus, integrasi skip/lulus).
- Output `.venv/bin/python -c "from src.api.infrastructure.search import ping; print(ping())"`.
- `git diff --stat` hanya: `requirements.txt`, `src/api/infrastructure/search.py`, `tests/test_search.py`.

## Metadata
- status: todo
- project: zeus-e2e-sandbox
- owner: hercules
- ticket: -
- mulai: 2026-12-27
- target: 2026-12-27
- mr: -
