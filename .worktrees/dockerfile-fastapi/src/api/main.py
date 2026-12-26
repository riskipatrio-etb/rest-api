import os

from fastapi import FastAPI

from src.api.application.auth_service import AuthService
from src.api.application.item_service import ItemService
from src.api.infrastructure.memory_item_repository import InMemoryItemRepository
from src.api.infrastructure.memory_user_repository import InMemoryUserRepository
from src.api.presentation.app import create_app as build_app


def create_app() -> FastAPI:
    service = ItemService(InMemoryItemRepository())
    auth_service = AuthService(
        InMemoryUserRepository(), secret=os.environ.get("AUTH_SECRET") or None
    )
    return build_app(service, auth_service)


app = create_app()
