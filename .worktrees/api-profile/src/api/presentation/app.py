from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from src.api.application.item_service import ItemService, NotFoundError
from src.api.presentation.routes import build_router


def create_app(service: ItemService) -> FastAPI:
    app = FastAPI(title="ZEUS Items API")

    @app.exception_handler(NotFoundError)
    def not_found(_: Request, exc: NotFoundError) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": str(exc)})

    @app.exception_handler(ValueError)
    def invalid(_: Request, exc: ValueError) -> JSONResponse:
        return JSONResponse(status_code=422, content={"detail": str(exc)})

    app.include_router(build_router(service))
    return app
