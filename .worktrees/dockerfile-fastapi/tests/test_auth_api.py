import base64
import re

import pytest
from fastapi.testclient import TestClient

from src.api.main import create_app


@pytest.fixture()
def client() -> TestClient:
    return TestClient(create_app())


def _basic(username: str, password: str) -> str:
    return "Basic " + base64.b64encode(f"{username}:{password}".encode()).decode()


def test_login_valid(client: TestClient) -> None:
    res = client.post("/api/login", json={"username": "admin", "password": "admin123"})
    assert res.status_code == 200
    token = res.json()["token"]
    assert re.fullmatch(r"admin:\d+:[0-9a-f]{64}", token)


@pytest.mark.parametrize(
    "payload",
    [
        {"username": "admin", "password": "wrong"},
        {"username": "", "password": ""},
        {},
    ],
)
def test_login_invalid(client: TestClient, payload: dict) -> None:
    res = client.post("/api/login", json=payload)
    assert res.status_code == 401
    assert res.json() == {"detail": "Invalid credentials"}


def test_me_requires_auth(client: TestClient) -> None:
    assert client.get("/api/me").status_code == 401
    res = client.get("/api/me", headers={"Authorization": "Bearer invalid"})
    assert res.status_code == 401
    assert res.json() == {"detail": "Unauthorized"}


def test_me_bearer_and_basic(client: TestClient) -> None:
    token = client.post(
        "/api/login", json={"username": "admin", "password": "admin123"}
    ).json()["token"]
    bearer = client.get("/api/me", headers={"Authorization": f"Bearer {token}"})
    assert bearer.status_code == 200
    assert bearer.json() == {"user": {"username": "admin"}}

    basic = client.get(
        "/api/me", headers={"Authorization": _basic("admin", "admin123")}
    )
    assert basic.status_code == 200

    wrong = client.get(
        "/api/me", headers={"Authorization": _basic("admin", "nope")}
    )
    assert wrong.status_code == 401


def test_me_malformed_auth_headers(client: TestClient) -> None:
    for header in ["Basic !!!", "Basic", "Digest abc", "Bearer"]:
        res = client.get("/api/me", headers={"Authorization": header})
        assert res.status_code == 401
        assert res.json() == {"detail": "Unauthorized"}


def test_items_unprotected(client: TestClient) -> None:
    assert client.get("/items").status_code == 200
