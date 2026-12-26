import ast
import importlib
from pathlib import Path

import pymongo
import pytest

from src.api.infrastructure import mongo

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture(autouse=True)
def _reset_client():
    mongo._client = None
    yield
    mongo._client = None


class FakeClient:
    def __init__(self, events: list[str] | None = None) -> None:
        self.events = events if events is not None else []
        self.admin = self

    def __getitem__(self, key: str):
        self.events.append(key)
        return self

    def command(self, name: str):
        self.events.append(f"command:{name}")
        return {"ok": 1}


def test_default_config(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("MONGODB_URI", raising=False)
    monkeypatch.delenv("MONGODB_DB", raising=False)
    assert mongo.get_mongo_config() == mongo.MongoConfig(
        uri="mongodb://localhost:27017", db_name="zeus"
    )
    monkeypatch.setenv("MONGODB_URI", "")
    monkeypatch.setenv("MONGODB_DB", "")
    assert mongo.get_mongo_config() == mongo.MongoConfig(
        uri="mongodb://localhost:27017", db_name="zeus"
    )


def test_env_override(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MONGODB_URI", "mongodb://u:p@localhost:27018")
    monkeypatch.setenv("MONGODB_DB", "testdb")
    assert mongo.get_mongo_config() == mongo.MongoConfig(
        uri="mongodb://u:p@localhost:27018", db_name="testdb"
    )


def test_blank_db_name_raises(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MONGODB_DB", "   ")
    with pytest.raises(ValueError):
        mongo.get_mongo_config()


def test_no_connection_at_import(monkeypatch: pytest.MonkeyPatch) -> None:
    def forbidden(*args, **kwargs):
        raise AssertionError("MongoClient dipanggil saat import")

    monkeypatch.setattr(pymongo, "MongoClient", forbidden)
    importlib.reload(mongo)


def test_get_client_lazy_and_cached(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[tuple, dict]] = []

    def fake_mongo_client(*args, **kwargs):
        calls.append((args, kwargs))
        return FakeClient()

    monkeypatch.setattr(pymongo, "MongoClient", fake_mongo_client)
    first = mongo.get_client()
    second = mongo.get_client()
    assert first is second
    assert len(calls) == 1
    assert calls[0][0] == ("mongodb://localhost:27017",)
    assert calls[0][1] == {"serverSelectionTimeoutMS": 3000}


def test_get_database_uses_config(monkeypatch: pytest.MonkeyPatch) -> None:
    events: list[str] = []
    monkeypatch.setattr(mongo, "_client", FakeClient(events))
    mongo.get_database()
    assert events[-1] == "zeus"


def test_get_collection_valid(monkeypatch: pytest.MonkeyPatch) -> None:
    events: list[str] = []
    monkeypatch.setattr(mongo, "_client", FakeClient(events))
    mongo.get_collection("items")
    assert events == ["zeus", "items"]


def test_get_collection_invalid(monkeypatch: pytest.MonkeyPatch) -> None:
    def forbidden(*args, **kwargs):
        raise AssertionError("client dipanggil untuk nama invalid")

    monkeypatch.setattr(pymongo, "MongoClient", forbidden)
    for name in ("", "   ", None, 123):
        with pytest.raises(ValueError):
            mongo.get_collection(name)  # type: ignore[arg-type]


def test_ping_true(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeClient()
    monkeypatch.setattr(mongo, "_client", fake)
    assert mongo.ping() is True
    assert "command:ping" in fake.events


def test_ping_error_propagates(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeClient()

    def boom(name: str):
        raise pymongo.errors.ConnectionFailure("down")

    fake.command = boom  # type: ignore[method-assign]
    monkeypatch.setattr(mongo, "_client", fake)
    with pytest.raises(pymongo.errors.ConnectionFailure):
        mongo.ping()


def test_mongo_not_imported_by_presentation() -> None:
    for path in (ROOT / "src" / "api" / "presentation").glob("*.py"):
        tree = ast.parse(path.read_text())
        imports: set[str] = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                imports.update(alias.name for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module:
                imports.add(node.module)
        assert not any("mongo" == name.split(".")[-1] for name in imports), (
            f"{path} imports mongo directly: {imports}"
        )


def test_ping_local_mongodb() -> None:
    try:
        assert mongo.ping() is True
    except pymongo.errors.PyMongoError:
        pytest.skip("MongoDB local tidak tersedia")
