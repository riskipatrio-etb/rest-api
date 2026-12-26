"""Wrapper OpenSearch/Elasticsearch tipis: config env, lazy client, operasi dasar.

Pemakaian:
    from src.api.infrastructure.search import ensure_index, index_document, search
    ensure_index("docs")
    index_document("1", {"name": "budi"})
    search("budi")
"""

import os
from dataclasses import dataclass

DEFAULT_SEARCH_URL = "http://localhost:9200"
DEFAULT_SEARCH_INDEX = "zeus"

_client = None


@dataclass(frozen=True)
class SearchConfig:
    url: str
    username: str
    password: str
    index: str


def get_search_config() -> SearchConfig:
    url = (os.getenv("SEARCH_URL") or DEFAULT_SEARCH_URL).strip()
    if not url.startswith(("http://", "https://")):
        raise ValueError("SEARCH_URL harus diawali http:// atau https://")
    return SearchConfig(
        url=url,
        username=(os.getenv("SEARCH_USERNAME") or "").strip(),
        password=(os.getenv("SEARCH_PASSWORD") or "").strip(),
        index=(os.getenv("SEARCH_INDEX") or "").strip() or DEFAULT_SEARCH_INDEX,
    )


def get_client():
    global _client
    if _client is None:
        from opensearchpy import OpenSearch

        cfg = get_search_config()
        auth = (cfg.username, cfg.password) if cfg.username and cfg.password else None
        _client = OpenSearch(
            hosts=[cfg.url], http_auth=auth, timeout=3, max_retries=0
        )
    return _client


def _validate_index(name) -> str:
    if name is None:
        return get_search_config().index
    if not isinstance(name, str) or not name.strip():
        raise ValueError("Nama index harus string non-kosong")
    return name.strip()


def _validate_id(id) -> str:
    if not isinstance(id, str) or not id.strip():
        raise ValueError("id harus string non-kosong")
    return id.strip()


def ensure_index(name: str, mapping: dict | None = None) -> str:
    name = _validate_index(name)
    client = get_client()
    if not client.indices.exists(index=name):
        body = {"mappings": mapping} if mapping else {}
        client.indices.create(index=name, body=body)
    return name


def index_document(id: str, doc: dict, index: str | None = None) -> str:
    id = _validate_id(id)
    index = _validate_index(index)
    if not isinstance(doc, dict):
        raise ValueError("doc harus dict")
    get_client().index(index=index, id=id, body=doc, refresh=True)
    return id


def get_document(id: str, index: str | None = None) -> dict:
    return get_client().get(index=_validate_index(index), id=_validate_id(id))


def delete_document(id: str, index: str | None = None) -> None:
    get_client().delete(index=_validate_index(index), id=_validate_id(id))


def search(
    query: str | dict, index: str | None = None, size: int = 10, from_: int = 0
) -> dict:
    index = _validate_index(index)
    for value in (size, from_):
        if not isinstance(value, int) or isinstance(value, bool) or value < 0:
            raise ValueError("size dan from_ harus integer >= 0")
    if isinstance(query, str):
        if not query.strip():
            raise ValueError("query tidak boleh kosong")
        body = {"query": {"query_string": {"query": query}}}
    elif isinstance(query, dict):
        body = query
    else:
        raise ValueError("query harus str atau dict")
    return get_client().search(index=index, body=body, size=size, from_=from_)


def ping() -> bool:
    return get_client().ping()
