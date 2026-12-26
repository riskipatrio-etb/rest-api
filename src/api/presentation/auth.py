import base64
import binascii

from src.api.application.auth_service import AuthService


def resolve_user(authorization: str | None, auth_service: AuthService) -> str | None:
    if not authorization:
        return None
    scheme, _, value = authorization.partition(" ")
    if not value:
        return None
    if scheme == "Bearer":
        return auth_service.validate_token(value)
    if scheme == "Basic":
        try:
            decoded = base64.b64decode(value, validate=True).decode("utf-8")
        except (binascii.Error, ValueError):
            return None
        username, sep, password = decoded.partition(":")
        if not sep:
            return None
        return auth_service.authenticate(username, password)
    return None
