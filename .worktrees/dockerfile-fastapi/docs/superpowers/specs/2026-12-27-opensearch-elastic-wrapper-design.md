# Desain: Wrapper OpenSearch / Elasticsearch

## Tujuan
Satu titik akses search engine untuk modul infrastructure (`src/api`) agar modul lain bisa mengakses client, membuat index, indexing dokumen, pencarian, dan health check tanpa menduplikasi konfigurasi, mengikuti pola wrapper MinIO (`storage.py`) dan MongoDB (`mongo.py`): config via env, lazy client, error diteruskan, teruji tanpa server.

Belum ada kode search engine di repo. Permintaan "bikinin wrapper opensearch/elastic" belum menentukan target, library, dan cakupan operasi.

## Lingkup
- In (usulan): `src/api/infrastructure/search.py` — config env (`SEARCH_URL` default `http://localhost:9200`, `SEARCH_USERNAME`/`SEARCH_PASSWORD` opsional, `SEARCH_INDEX` default `zeus`), lazy client, `ensure_index(name, mapping=None)`, `index_document(id, doc, index=None)`, `get_document(id, index=None)`, `delete_document(id, index=None)`, `search(query, index=None, size=10, from_=0)`, `ping()`; dependency `opensearch-py` di `requirements.txt`; test pytest unit fake/monkeypatch tanpa server + test integrasi skip bila server tidak ada.
- Out: migrasi/repository `Item` ke search engine, perubahan API/route existing, skema/mapping domain, ingest pipeline, bulk/reindex, auth lanjutan (IAM/role), cluster/multi-node, deployment server, frontend.

## Pendekatan
A. **`opensearch-py` client + wrapper tipis lazy (rekomendasi)**: satu library native OpenSearch; `elasticsearch-py` 7.x memang kompatibel dengan OpenSearch 1.x, tapi tidak untuk OpenSearch 2.x+. Satu wrapper untuk keduanya (OpenSearch = fork ES 7.10). Konsisten pola `storage.py`/`mongo.py`, paling sedikit kode.
B. `elasticsearch-py` 8.x: native Elastic 8, tapi kompatibilitas dengan OpenSearch 2.x dibatasi (perlu `compatibility mode`/header). Menambah risiko bila target sebenarnya OpenSearch.
C. Dua wrapper (`opensearch.py` + `elastic.py`) atau factory `SEARCH_ENGINE`: duplikasi config/client, belum ada kebutuhan nyata → tidak YAGNI. Tambahkan bila memang butuh keduanya.
D. HTTP `urllib`/`httpx` mentah: tanpa dependency baru, tapi banyak kode boilerplate (auth, retry, serialisasi) dan mengulang pekerjaan library → tidak dipilih.

## Desain (A)
- `src/api/infrastructure/search.py`:
  - `@dataclass(frozen=True) SearchConfig(url, username, password, index)` + `get_search_config()` dari env (`SEARCH_URL`, `SEARCH_USERNAME`, `SEARCH_PASSWORD`, `SEARCH_INDEX`); username/password opsional (tanpa auth bila kosong).
  - `get_client()`: lazy `from opensearchpy import OpenSearch`; cache `_client` global (reset di test); `timeout`/`max_retries` kecil (mis. timeout 3, retries 0/1) agar gagal cepat.
  - `_validate_index(name)` / `_validate_id(id)`: non-empty string → else `ValueError`.
  - `ensure_index(name, mapping=None)`: idempotent — bila `indices.exists` True return; else `indices.create` dengan `mappings` opsional.
  - `index_document(id, doc, index=None)`: `client.index(index=..., id=..., body=doc, refresh=True)`.
  - `get_document(id, index=None)`, `delete_document(id, index=None)`, `search(query, index=None, size=10, from_=0)` (query string atau dict body; cek bentuk di approval), `ping()` → `client.ping()`.
  - Tidak ada koneksi saat import (lazy), sehingga import/test tanpa server tetap jalan.
- Docstring pemakaian singkat di atas modul seperti `storage.py`.

## Penanganan Error
- Env tidak ada → pakai default local; URL kosong/bukan http(s) → `ValueError`.
- Nama index/id kosong/bukan string → `ValueError`.
- Error koneksi/operasi `opensearchpy` (`ConnectionError`, `NotFoundError`, `TransportError`) dibiarkan naik, tidak ditelan; `get_document`/`delete_document` pada id tidak ada: **terbuka** (rekomendasi: biarkan `NotFoundError` naik, konsisten wrapper lain).
- `ping()`: **terbuka** — rekomendasi `client.ping()` return `bool` (tidak raise untuk koneksi gagal), atau biarkan error naik. Lihat Pertanyaan Terbuka.

## Cara Test
- `tests/test_search.py` (pytest, tanpa server): config default/override env, validasi URL/index/id, lazy import/client (patch `opensearchpy.OpenSearch`), fake client untuk `ensure_index` (exists true/false + mapping), `index_document`, `get_document`, `delete_document`, `search`, `ping`; autouse fixture reset `_client`.
- Test integrasi `test_ping_local_server()` skip bila server tidak tersedia (`pytest.skip`).
- Test isolasi (pola `test_items.py`): `presentation` tidak mengimpor `search`.
- Verifikasi: `.venv/bin/pytest -q`.

## Asumsi
- Target wrapper Python FastAPI (`src/api/infrastructure`), konsisten wrapper MinIO/MongoDB.
- Server local default `http://localhost:9200`, tanpa auth default; kompatibel OpenSearch 2.x (dan sebagian Elastic 7.x via `opensearch-py`).
- Tidak butuh async client (`AsyncOpenSearch`) karena route FastAPI existing sinkron.

## Pertanyaan Terbuka
1. Target modul: Python FastAPI (`src/api/infrastructure`) atau Node.js backend? (rekomendasi: Python, konsisten wrapper MinIO/MongoDB)
2. Engine target: OpenSearch 2.x, Elasticsearch 7.x, atau keduanya? (rekomendasi: `opensearch-py`, satu wrapper untuk OpenSearch; Elastic 8 butuh client berbeda)
3. Cakupan operasi: minimal `ping/ensure_index/index_document/get_document/delete_document/search`, atau perlu `bulk`/`update_document`/`delete_by_query`? (rekomendasi: minimal, tambah `bulk` bila perlu)
4. Nama modul: `search.py` dengan env `SEARCH_*`, atau `opensearch.py` dengan env `OPENSEARCH_*`? (rekomendasi: `search.py` + `SEARCH_*` netral terhadap engine)
5. `ping()` return `False` saat gagal atau biarkan exception naik? (rekomendasi: `client.ping()` return bool)
6. `get_document`/`delete_document` id tidak ada: biarkan `NotFoundError` naik atau return `None`/`False`? (rekomendasi: exception naik)
7. Default index `zeus` dan URL `http://localhost:9200`? (rekomendasi: ya, override via env)
