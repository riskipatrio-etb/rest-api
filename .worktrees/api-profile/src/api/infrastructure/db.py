import os
from collections.abc import Iterator
from contextlib import contextmanager

import psycopg

DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/postgres"


def get_database_url() -> str:
    return os.environ.get("DATABASE_URL") or DEFAULT_DATABASE_URL


def connect() -> psycopg.Connection:
    return psycopg.connect(get_database_url())


@contextmanager
def transaction() -> Iterator[psycopg.Connection]:
    with psycopg.connect(get_database_url()) as conn:
        yield conn


def ping() -> bool:
    try:
        with transaction() as conn:
            conn.execute("SELECT 1")
        return True
    except psycopg.OperationalError:
        return False
