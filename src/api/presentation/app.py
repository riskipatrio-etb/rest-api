from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from src.api.application.auth_service import AuthService
from src.api.application.item_service import ItemService, NotFoundError
from src.api.presentation.auth import resolve_user
from src.api.presentation.routes import build_router

DOCS_PATHS = {"/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"}


def create_app(service: ItemService, auth_service: AuthService) -> FastAPI:
    app = FastAPI(title="ZEUS Items API")

    @app.exception_handler(NotFoundError)
    def not_found(_: Request, exc: NotFoundError) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": str(exc)})

    @app.exception_handler(ValueError)
    def invalid(_: Request, exc: ValueError) -> JSONResponse:
        return JSONResponse(status_code=422, content={"detail": str(exc)})

    app.include_router(build_router(service, auth_service))

    @app.middleware("http")
    async def protect_docs(request: Request, call_next):
        if request.url.path in DOCS_PATHS and resolve_user(
            request.headers.get("authorization"), auth_service
        ) is None:
            return JSONResponse(
                status_code=401,
                content={"detail": "Unauthorized"},
                headers={"WWW-Authenticate": 'Basic realm="ZEUS"'},
            )
        return await call_next(request)

    return app
