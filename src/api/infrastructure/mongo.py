"""Wrapper MongoDB tipis: config env, lazy client, akses db/collection, ping.

Pemakaian:
    from src.api.infrastructure.mongo import get_collection, ping
    items = get_collection("items")
    ping()
"""

import os
from dataclasses import dataclass

DEFAULT_MONGODB_URI = "mongodb://localhost:27017"
DEFAULT_MONGODB_DB = "zeus"
SERVER_SELECTION_TIMEOUT_MS = 3000

_client = None


@dataclass(frozen=True)
class MongoConfig:
    uri: str
    db_name: str


def get_mongo_config() -> MongoConfig:
    uri = (os.getenv("MONGODB_URI") or DEFAULT_MONGODB_URI).strip()
    db_name = (os.getenv("MONGODB_DB") or DEFAULT_MONGODB_DB).strip()
    if not uri:
        raise ValueError("MONGODB_URI tidak boleh kosong")
    if not db_name:
        raise ValueError("MONGODB_DB tidak boleh kosong")
    return MongoConfig(uri=uri, db_name=db_name)


def get_client():
    global _client
    if _client is None:
        from pymongo import MongoClient

        _client = MongoClient(
            get_mongo_config().uri,
            serverSelectionTimeoutMS=SERVER_SELECTION_TIMEOUT_MS,
        )
    return _client


def get_database():
    return get_client()[get_mongo_config().db_name]


def get_collection(name: str):
    if not isinstance(name, str) or not name.strip():
        raise ValueError("Nama collection harus string non-kosong")
    return get_database()[name]


def ping() -> bool:
    get_client().admin.command("ping")
    return True
