"""Admin endpoints under /admin/users: find people, change their role, block them.

A blocked account is refused on its next request (see auth/dependencies.py).
"""

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.common.pagination import PageDep, paginate
from app.common.schemas import Page
from app.common.types import PyObjectId
from app.core.exceptions import BadRequestError, NotFoundError
from app.modules.auth.dependencies import CurrentUserDep, UserRepositoryDep, require_admin
from app.modules.users.schemas import AdminUserFilter, AdminUserOut, AdminUserUpdate

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin/users", tags=["admin"], dependencies=[Depends(require_admin)])


@router.get("", response_model=Page[AdminUserOut], summary="All accounts, newest first")
async def list_users(
    users: UserRepositoryDep,
    params: PageDep,
    q: Annotated[str, Query(max_length=100, description="Part of an email or name")] = "",
    show: AdminUserFilter = AdminUserFilter.ALL,
) -> Page[AdminUserOut]:
    items, total = await users.search(q.strip(), show, skip=params.skip, limit=params.limit)
    return paginate([AdminUserOut.model_validate(u) for u in items], total, params)


@router.patch("/{user_id}", response_model=AdminUserOut, summary="Change a role, block or unblock")
async def update_user(
    user_id: PyObjectId, body: AdminUserUpdate, admin: CurrentUserDep, users: UserRepositoryDep
) -> AdminUserOut:
    # Also means the site can't lose its last admin.
    if user_id == admin.id:
        raise BadRequestError("You can't change your own role or block yourself")
    changes = body.model_dump(mode="json", exclude_none=True)
    updated = await users.update(user_id, changes)
    if updated is None:
        raise NotFoundError("User not found")
    logger.info("Admin %s changed user %s: %s", admin.id, user_id, changes)
    return AdminUserOut.model_validate(updated)
