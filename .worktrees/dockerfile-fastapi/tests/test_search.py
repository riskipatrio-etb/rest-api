import ast
import importlib
from pathlib import Path

import opensearchpy
import pytest
from opensearchpy.exceptions import ConnectionError as OSConnectionError
from opensearchpy.exceptions import NotFoundError

from src.api.infrastructure import search

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture(autouse=True)
def _reset(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(search, "_client", None)
    for key in ("SEARCH_URL", "SEARCH_USERNAME", "SEARCH_PASSWORD", "SEARCH_INDEX"):
        monkeypatch.delenv(key, raising=False)
    yield
    search._client = None


class FakeIndices:
    def __init__(self, events: list, exists: bool = True) -> None:
        self.events = events
        self._exists = exists

    def exists(self, index: str):
        self.events.append(("exists", index))
        return self._exists

    def create(self, index: str, body: dict):
        self.events.append(("create", index, body))
        return {"acknowledged": True}


class FakeClient:
    def __init__(self, exists: bool = True, ping_result: bool = True) -> None:
        self.events: list = []
        self.indices = FakeIndices(self.events, exists=exists)
        self.ping_result = ping_result
        self.error: Exception | None = None

    def _maybe_raise(self) -> None:
        if self.error is not None:
            raise self.error

    def index(self, index: str, id: str, body: dict, refresh: bool = False):
        self._maybe_raise()
        self.events.append(("index", index, id, body, refresh))
        return {"result": "created"}

    def get(self, index: str, id: str):
        self._maybe_raise()
        self.events.append(("get", index, id))
        return {"_id": id, "_source": {"name": "x"}}

    def delete(self, index: str, id: str):
        self._maybe_raise()
        self.events.append(("delete", index, id))
        return {"result": "deleted"}

    def search(self, index: str, body: dict, size: int = 10, from_: int = 0):
        self._maybe_raise()
        self.events.append(("search", index, body, size, from_))
        return {"hits": {"hits": []}}

    def ping(self):
        self._maybe_raise()
        self.events.append(("ping",))
        return self.ping_result


@pytest.fixture()
def fake(monkeypatch: pytest.MonkeyPatch) -> FakeClient:
    client = FakeClient()
    monkeypatch.setattr(search, "get_client", lambda: client)
    return client


def test_config_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    assert search.get_search_config() == search.SearchConfig(
        url="http://localhost:9200", username="", password="", index="zeus"
    )
    monkeypatch.setenv("SEARCH_URL", "")
    monkeypatch.setenv("SEARCH_INDEX", "")
    assert search.get_search_config() == search.SearchConfig(
        url="http://localhost:9200", username="", password="", index="zeus"
    )


def test_config_env_override(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SEARCH_URL", "https://search.local:9200")
    monkeypatch.setenv("SEARCH_USERNAME", "u")
    monkeypatch.setenv("SEARCH_PASSWORD", "p")
    monkeypatch.setenv("SEARCH_INDEX", "docs")
    assert search.get_search_config() == search.SearchConfig(
        url="https://search.local:9200", username="u", password="p", index="docs"
    )
    monkeypatch.setenv("SEARCH_INDEX", " ")
    assert search.get_search_config().index == "zeus"


def test_invalid_url_raises(monkeypatch: pytest.MonkeyPatch) -> None:
    for url in ("ftp://x", "localhost:9200"):
        monkeypatch.setenv("SEARCH_URL", url)
        with pytest.raises(ValueError):
            search.get_search_config()


def test_no_connection_at_import(monkeypatch: pytest.MonkeyPatch) -> None:
    def forbidden(*args, **kwargs):
        raise AssertionError("OpenSearch dipanggil saat import")

    monkeypatch.setattr(opensearchpy, "OpenSearch", forbidden)
    importlib.reload(search)
    search._client = None


def test_client_lazy_cached_and_auth(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[tuple, dict]] = []

    def factory(*args, **kwargs):
        calls.append((args, kwargs))
        return FakeClient()

    monkeypatch.setattr(opensearchpy, "OpenSearch", factory)
    first = search.get_client()
    second = search.get_client()
    assert first is second
    assert len(calls) == 1
    _, kwargs = calls[0]
    assert kwargs["hosts"] == ["http://localhost:9200"]
    assert kwargs["http_auth"] is None
    assert kwargs["timeout"] == 3
    assert kwargs["max_retries"] == 0

    search._client = None
    monkeypatch.setenv("SEARCH_USERNAME", "u")
    monkeypatch.setenv("SEARCH_PASSWORD", "p")
    search.get_client()
    assert calls[-1][1]["http_auth"] == ("u", "p")


def test_validate_index_and_id() -> None:
    assert search._validate_index(None) == "zeus"
    assert search._validate_index(" docs ") == "docs"
    assert search._validate_id(" 1 ") == "1"
    for bad in ("", "   ", 123):
        with pytest.raises(ValueError):
            search._validate_index(bad)
        with pytest.raises(ValueError):
            search._validate_id(bad)


def test_ensure_index_creates_when_missing(fake: FakeClient) -> None:
    fake.indices._exists = False
    mapping = {"properties": {"name": {"type": "text"}}}
    assert search.ensure_index("docs", mapping) == "docs"
    assert ("create", "docs", {"mappings": mapping}) in fake.events


def test_ensure_index_idempotent_when_exists(fake: FakeClient) -> None:
    assert search.ensure_index("docs") == "docs"
    assert fake.events == [("exists", "docs")]


def test_ensure_index_without_mapping(fake: FakeClient) -> None:
    fake.indices._exists = False
    assert search.ensure_index("docs") == "docs"
    assert ("create", "docs", {}) in fake.events


def test_index_document(fake: FakeClient) -> None:
    assert search.index_document("1", {"name": "budi"}) == "1"
    assert ("index", "zeus", "1", {"name": "budi"}, True) in fake.events
    with pytest.raises(ValueError):
        search.index_document("1", "bukan dict")  # type: ignore[arg-type]


def test_get_document(fake: FakeClient) -> None:
    assert search.get_document("1", index="docs")["_id"] == "1"
    assert ("get", "docs", "1") in fake.events


def test_get_document_not_found_propagates(fake: FakeClient) -> None:
    fake.error = NotFoundError(404, "not found", {})
    with pytest.raises(NotFoundError):
        search.get_document("missing")


def test_delete_document(fake: FakeClient) -> None:
    assert search.delete_document("1") is None
    assert ("delete", "zeus", "1") in fake.events
    fake.error = NotFoundError(404, "not found", {})
    with pytest.raises(NotFoundError):
        search.delete_document("missing")


def test_search_string_query(fake: FakeClient) -> None:
    search.search("budi")
    assert (
        "search",
        "zeus",
        {"query": {"query_string": {"query": "budi"}}},
        10,
        0,
    ) in fake.events


def test_search_dict_query(fake: FakeClient) -> None:
    body = {"query": {"match_all": {}}}
    search.search(body, index="docs", size=5, from_=2)
    assert ("search", "docs", body, 5, 2) in fake.events


def test_search_invalid(fake: FakeClient) -> None:
    for bad in (123, None, ""):
        with pytest.raises(ValueError):
            search.search(bad)  # type: ignore[arg-type]
    for kwargs in ({"size": -1}, {"from_": -1}, {"size": True}, {"from_": 1.5}):
        with pytest.raises(ValueError):
            search.search("budi", **kwargs)  # type: ignore[arg-type]


def test_ping_true(fake: FakeClient) -> None:
    assert search.ping() is True


def test_ping_false(fake: FakeClient) -> None:
    fake.ping_result = False
    assert search.ping() is False


def test_ping_error_propagates(fake: FakeClient) -> None:
    fake.error = OSConnectionError("N/A", "connection refused", None)
    with pytest.raises(OSConnectionError):
        search.ping()


def test_ping_local_server() -> None:
    try:
        alive = search.ping()
    except Exception as exc:
        pytest.skip(f"Search server tidak tersedia: {exc}")
    if not alive:
        pytest.skip("Search server tidak tersedia: ping False")


def test_search_not_imported_by_presentation() -> None:
    for path in (ROOT / "src" / "api" / "presentation").glob("*.py"):
        tree = ast.parse(path.read_text())
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                assert all("search" not in a.name for a in node.names), path
            elif isinstance(node, ast.ImportFrom) and node.module:
                assert "search" not in node.module, path
