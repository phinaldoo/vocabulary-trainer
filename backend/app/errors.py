from collections.abc import Sequence
from typing import Any

from fastapi import Request
from fastapi.responses import JSONResponse


class ApiError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def validation_details(errors: Sequence[Any], *, limit: int = 5) -> list[str]:
    """Return bounded field paths and messages without the raw input or context."""

    details: list[str] = []
    for error in errors[:limit]:
        path = ""
        for part in error["loc"][1:]:  # Skip the leading "body", "query" or "path".
            path += f"[{part}]" if isinstance(part, int) else f".{part}" if path else str(part)
        message = str(error["msg"]).removeprefix("Value error, ")
        details.append((f"{path}: {message}" if path else message)[:300])
    return details


async def api_error_handler(request: Request, exc: ApiError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": {"code": exc.code, "message": exc.message},
            "request_id": getattr(request.state, "request_id", None),
        },
        headers={"Cache-Control": "private, no-store"},
    )
