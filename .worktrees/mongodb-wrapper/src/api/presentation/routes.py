from fastapi import APIRouter, Response

from src.api.application.item_service import ItemService
from src.api.presentation.schemas import ItemCreate, ItemResponse, ItemUpdate


def build_router(service: ItemService) -> APIRouter:
    router = APIRouter()

    @router.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @router.get("/items", response_model=list[ItemResponse])
    def list_items() -> list[ItemResponse]:
        return [ItemResponse.model_validate(item) for item in service.list()]

    @router.post("/items", status_code=201, response_model=ItemResponse)
    def create_item(payload: ItemCreate) -> ItemResponse:
        item = service.create(name=payload.name, description=payload.description)
        return ItemResponse.model_validate(item)

    @router.get("/items/{item_id}", response_model=ItemResponse)
    def get_item(item_id: str) -> ItemResponse:
        return ItemResponse.model_validate(service.get(item_id))

    @router.put("/items/{item_id}", response_model=ItemResponse)
    def update_item(item_id: str, payload: ItemUpdate) -> ItemResponse:
        item = service.update(
            item_id, name=payload.name, description=payload.description
        )
        return ItemResponse.model_validate(item)

    @router.delete("/items/{item_id}", status_code=204)
    def delete_item(item_id: str) -> Response:
        service.delete(item_id)
        return Response(status_code=204)

    return router
