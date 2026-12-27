"""HTTP middleware: CORS, security headers, body size limit, request id and logging."""

import contextlib
import logging
import re
import time
import uuid

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import Settings
from app.core.exceptions import error_response
from app.core.logging import request_id_ctx

logger = logging.getLogger("app.request")

REQUEST_ID_HEADER = "X-Request-ID"
# It ends up on every log line, so nothing long or odd.
_REQUEST_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")

# The largest real request (a guest's watch history) is far smaller.
MAX_BODY_BYTES = 256 * 1024

# This API only serves data and images, so its responses never need to run or load anything.
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
    "Strict-Transport-Security": "max-age=31536000",
}


class _BodyTooLargeError(Exception):
    pass


class BodyLimitMiddleware:
    """Refuses bodies over MAX_BODY_BYTES, before they fill the memory."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        received = 0
        too_large = False

        async def limited_receive() -> Message:
            # Counted while reading: Content-Length can be missing.
            nonlocal received, too_large
            message = await receive()
            received += len(message.get("body", b""))
            if received > MAX_BODY_BYTES:
                too_large = True
                raise _BodyTooLargeError
            return message

        async def guarded_send(message: Message) -> None:
            if not too_large:  # whatever the app makes of the broken read is replaced below
                await send(message)

        length = dict(scope["headers"]).get(b"content-length", b"")
        if length.isdigit() and int(length) > MAX_BODY_BYTES:
            too_large = True
        else:
            with contextlib.suppress(_BodyTooLargeError):
                await self.app(scope, limited_receive, guarded_send)
        if too_large:
            response = error_response(413, "body_too_large", "That request is too large")
            await response(scope, receive, send)


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Gives each request an id, times it, and logs one line when it finishes.

    An incoming X-Request-ID (e.g. from a load balancer) is reused so a request
    can be traced across services; otherwise a new one is generated.
    """

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        request_id = request.headers.get(REQUEST_ID_HEADER, "")
        if not _REQUEST_ID.fullmatch(request_id):
            request_id = uuid.uuid4().hex[:16]
        token = request_id_ctx.set(request_id)
        started = time.perf_counter()

        try:
            try:
                response = await call_next(request)
            except Exception:
                # Handled here rather than by Starlette's outermost error handler so the
                # 500 still gets CORS headers, a request id and a log line.
                logger.exception("Unhandled error on %s %s", request.method, request.url.path)
                response = error_response(500, "internal_error", "Something went wrong")

            elapsed_ms = (time.perf_counter() - started) * 1000
            response.headers[REQUEST_ID_HEADER] = request_id
            response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.1f}"
            logger.info(
                "%s %s -> %d (%.1f ms)",
                request.method,
                request.url.path,
                response.status_code,
                elapsed_ms,
            )
            return response
        finally:
            request_id_ctx.reset(token)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        response = await call_next(request)
        response.headers.update(SECURITY_HEADERS)
        return response


def register_middleware(app: FastAPI, settings: Settings) -> None:
    # Starlette runs middleware in reverse order of registration, so CORS
    # (added last) is the outermost layer and also covers error responses.
    app.add_middleware(BodyLimitMiddleware)
    app.add_middleware(RequestContextMiddleware)
    if settings.is_production:  # in development they would break the /docs page
        app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,  # sign-ins travel in the Authorization header, never in cookies
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=[REQUEST_ID_HEADER],
    )
