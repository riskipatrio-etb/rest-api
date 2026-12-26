import base64

import pytest
from fastapi.testclient import TestClient

from src.api.main import create_app


@pytest.fixture()
def client() -> TestClient:
    return TestClient(create_app())


def _basic(username: str, password: str) -> str:
    return "Basic " + base64.b64encode(f"{username}:{password}".encode()).decode()


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"])
def test_docs_protected_without_auth(client: TestClient, path: str) -> None:
    res = client.get(path, follow_redirects=False)
    assert res.status_code == 401
    assert res.headers["www-authenticate"].startswith('Basic realm="ZEUS"')


def test_docs_basic_valid(client: TestClient) -> None:
    headers = {"Authorization": _basic("admin", "admin123")}
    docs = client.get("/docs", headers=headers)
    assert docs.status_code == 200
    assert "text/html" in docs.headers["content-type"]

    spec = client.get("/openapi.json", headers=headers)
    assert spec.status_code == 200
    body = spec.json()
    assert "openapi" in body and "paths" in body


def test_docs_bearer_valid_and_basic_wrong(client: TestClient) -> None:
    token = client.post(
        "/api/login", json={"username": "admin", "password": "admin123"}
    ).json()["token"]
    assert client.get("/openapi.json", headers={"Authorization": f"Bearer {token}"}).status_code == 200
    assert client.get(
        "/docs", headers={"Authorization": _basic("admin", "wrong")}
    ).status_code == 401


def test_items_still_public(client: TestClient) -> None:
    assert client.get("/items").status_code == 200
