"""Generic response schemas: paginated list, error body, message."""

from typing import Any

from pydantic import BaseModel, ConfigDict


class APIModel(BaseModel):
    """Base for every API schema: ignores unknown input fields and builds from objects/dicts."""

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class Page[T](APIModel):
    items: list[T]
    page: int
    limit: int
    total: int
    total_pages: int


class Message(APIModel):
    message: str


class ErrorDetail(APIModel):
    code: str
    message: str
    details: Any = None


class ErrorResponse(APIModel):
    """Documented in OpenAPI so the frontend knows the shape of every error."""

    error: ErrorDetail
