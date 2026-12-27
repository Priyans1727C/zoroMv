"""Mounts every module router under the versioned /api/v1 prefix.

When a module gets its first endpoint, import its router here and include it.
"""

from fastapi import APIRouter

from app.api import health
from app.modules.auth.router import router as auth_router
from app.modules.catalog.router import router as catalog_router
from app.modules.comments.admin import router as comments_admin_router
from app.modules.comments.router import router as comments_router
from app.modules.history.router import router as history_router
from app.modules.library.router import router as library_router
from app.modules.notifications.admin import router as notifications_admin_router
from app.modules.notifications.router import router as notifications_router
from app.modules.stats.admin import router as stats_admin_router
from app.modules.streaming.admin import router as streaming_admin_router
from app.modules.streaming.router import router as streaming_router
from app.modules.users.admin import router as users_admin_router
from app.modules.users.router import router as users_router

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth_router)
api_router.include_router(users_router)
api_router.include_router(history_router)
api_router.include_router(library_router)
api_router.include_router(comments_router)
api_router.include_router(notifications_router)
api_router.include_router(catalog_router)
api_router.include_router(streaming_router)
api_router.include_router(streaming_admin_router)
api_router.include_router(comments_admin_router)
api_router.include_router(users_admin_router)
api_router.include_router(stats_admin_router)
api_router.include_router(notifications_admin_router)
