from fastapi import FastAPI

from src.api.application.item_service import ItemService
from src.api.infrastructure.memory_item_repository import InMemoryItemRepository
from src.api.presentation.app import create_app as build_app


def create_app() -> FastAPI:
    service = ItemService(InMemoryItemRepository())
    return build_app(service)


app = create_app()
