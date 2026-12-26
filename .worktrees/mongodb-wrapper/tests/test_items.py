import ast
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from src.api.main import create_app

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture()
def client() -> TestClient:
    return TestClient(create_app())


def _imports(path: Path) -> set[str]:
    tree = ast.parse(path.read_text())
    found: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            found.add(node.module)
    return found


def test_health(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_create_item_valid(client: TestClient) -> None:
    response = client.post(
        "/items", json={"name": "Keyboard", "description": "Mechanical"}
    )
    assert response.status_code == 201
    body = response.json()
    assert body["id"]
    assert body["name"] == "Keyboard"
    assert body["description"] == "Mechanical"


def test_create_item_invalid(client: TestClient) -> None:
    assert client.post("/items", json={}).status_code == 422
    assert client.post("/items", json={"name": ""}).status_code == 422
    assert client.post("/items", json={"name": 123}).status_code == 422
    assert client.post("/items", json={"name": "   "}).status_code == 422


def test_get_item_found_and_missing(client: TestClient) -> None:
    created = client.post("/items", json={"name": "Mouse"}).json()
    found = client.get(f"/items/{created['id']}")
    assert found.status_code == 200
    assert found.json()["name"] == "Mouse"

    missing = client.get("/items/does-not-exist")
    assert missing.status_code == 404


def test_list_items(client: TestClient) -> None:
    assert client.get("/items").json() == []
    client.post("/items", json={"name": "A"})
    client.post("/items", json={"name": "B"})
    names = {item["name"] for item in client.get("/items").json()}
    assert names == {"A", "B"}


def test_update_item(client: TestClient) -> None:
    created = client.post(
        "/items", json={"name": "Old", "description": "desc"}
    ).json()
    response = client.put(f"/items/{created['id']}", json={"name": "New"})
    assert response.status_code == 200
    assert response.json()["name"] == "New"
    assert response.json()["description"] == "desc"

    assert client.put("/items/missing", json={"name": "X"}).status_code == 404
    assert client.put(f"/items/{created['id']}", json={"name": ""}).status_code == 422
    assert client.put(f"/items/{created['id']}", json={"name": "   "}).status_code == 422


def test_delete_item(client: TestClient) -> None:
    created = client.post("/items", json={"name": "Temp"}).json()
    deleted = client.delete(f"/items/{created['id']}")
    assert deleted.status_code == 204
    assert client.get(f"/items/{created['id']}").status_code == 404
    assert client.delete(f"/items/{created['id']}").status_code == 404


def test_domain_and_application_free_of_frameworks() -> None:
    forbidden = ("fastapi", "pydantic", "starlette", "uvicorn")
    for layer in ("domain", "application"):
        for path in (ROOT / "src" / "api" / layer).glob("*.py"):
            imports = _imports(path)
            assert not any(
                name.startswith(forbidden) for name in imports
            ), f"{path} imports framework: {imports}"


def test_presentation_does_not_import_infrastructure() -> None:
    for path in (ROOT / "src" / "api" / "presentation").glob("*.py"):
        imports = _imports(path)
        assert not any(
            ".infrastructure" in name for name in imports
        ), f"{path} imports infrastructure directly: {imports}"
