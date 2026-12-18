"""Logging setup: one consistent format, with the request id on every log line.

The request id is stored in a ContextVar by the request middleware, so any
logger.info(...) call made while handling a request is automatically tagged
with it, without passing the id around.
"""

import logging
import logging.config
from contextvars import ContextVar

from app.core.config import Settings

request_id_ctx: ContextVar[str] = ContextVar("request_id", default="-")


class RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_ctx.get()
        return True


def setup_logging(settings: Settings) -> None:
    logging.config.dictConfig(
        {
            "version": 1,
            "disable_existing_loggers": False,
            "filters": {"request_id": {"()": RequestIdFilter}},
            "formatters": {
                "default": {
                    "format": "%(asctime)s %(levelname)-7s [%(request_id)s] %(name)s: %(message)s",
                    "datefmt": "%Y-%m-%d %H:%M:%S",
                },
            },
            "handlers": {
                "console": {
                    "class": "logging.StreamHandler",
                    "formatter": "default",
                    "filters": ["request_id"],
                },
            },
            "root": {"handlers": ["console"], "level": settings.log_level},
            "loggers": {
                # Our middleware already logs each request; silence the duplicate access log.
                "uvicorn.access": {"level": "WARNING"},
                # PyMongo and httpx are very chatty at DEBUG.
                "pymongo": {"level": "WARNING"},
                "httpx": {"level": "WARNING"},
                "httpcore": {"level": "WARNING"},
            },
        }
    )
