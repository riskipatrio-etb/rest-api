import ast
import importlib
from pathlib import Path

import pytest
import psycopg

from src.api.infrastructure import db

ROOT = Path(__file__).resolve().parent.parent


class FakeConn:
    def __init__(self) -> None:
        self.events: list[str] = []
        self.executed: list[str] = []

    def __enter__(self):
        self.events.append("enter")
        return self

    def __exit__(self, exc_type, exc, tb):
        self.events.append("rollback" if exc_type else "commit")
        self.events.append("close")
        return False

    def execute(self, sql: str):
        self.executed.append(sql)


def _fake_connect(conn: FakeConn):
    def connect(url: str):
        conn.events.append(f"connect:{url}")
        return conn

    return connect


def test_default_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert db.get_database_url() == db.DEFAULT_DATABASE_URL
    monkeypatch.setenv("DATABASE_URL", "")
    assert db.get_database_url() == db.DEFAULT_DATABASE_URL


def test_env_override(monkeypatch: pytest.MonkeyPatch) -> None:
    url = "postgresql://u:p@localhost:5432/x"
    monkeypatch.setenv("DATABASE_URL", url)
    assert db.get_database_url() == url


def test_transaction_commit(monkeypatch: pytest.MonkeyPatch) -> None:
    conn = FakeConn()
    monkeypatch.setattr(db.psycopg, "connect", _fake_connect(conn))
    with db.transaction() as yielded:
        assert yielded is conn
    assert "commit" in conn.events
    assert "rollback" not in conn.events
    assert conn.events[-1] == "close"


def test_transaction_rollback_reraise(monkeypatch: pytest.MonkeyPatch) -> None:
    conn = FakeConn()
    monkeypatch.setattr(db.psycopg, "connect", _fake_connect(conn))
    with pytest.raises(RuntimeError, match="boom"):
        with db.transaction():
            raise RuntimeError("boom")
    assert "rollback" in conn.events
    assert "commit" not in conn.events
    assert conn.events[-1] == "close"


def test_ping_true(monkeypatch: pytest.MonkeyPatch) -> None:
    conn = FakeConn()
    monkeypatch.setattr(db.psycopg, "connect", _fake_connect(conn))
    assert db.ping() is True
    assert conn.executed == ["SELECT 1"]


def test_ping_false_when_unreachable(monkeypatch: pytest.MonkeyPatch) -> None:
    def down(url: str):
        raise psycopg.OperationalError("down")

    monkeypatch.setattr(db.psycopg, "connect", down)
    assert db.ping() is False


def test_no_connection_at_import(monkeypatch: pytest.MonkeyPatch) -> None:
    def forbidden(url: str):
        raise AssertionError("connect dipanggil saat import")

    monkeypatch.setattr(psycopg, "connect", forbidden)
    importlib.reload(db)


def test_db_module_imports_only_infrastructure_safe() -> None:
    for path in (ROOT / "src" / "api" / "presentation").glob("*.py"):
        tree = ast.parse(path.read_text())
        imports: set[str] = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                imports.update(alias.name for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module:
                imports.add(node.module)
        assert not any("db" == name.split(".")[-1] for name in imports), (
            f"{path} imports db directly: {imports}"
        )


def test_ping_local_postgres() -> None:
    if not db.ping():
        pytest.skip("Postgres local tidak tersedia")
    assert db.ping() is True

