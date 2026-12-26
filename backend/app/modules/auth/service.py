"""Turns a verified Firebase identity into a zoroMv user, and ends sessions."""

import logging

from pymongo.errors import DuplicateKeyError

from app.common.utils import utcnow
from app.core.exceptions import ConflictError, ForbiddenError
from app.integrations.firebase import FirebaseAuth, FirebaseIdentity
from app.modules.users.models import User, UserRole
from app.modules.users.repository import UserRepository

logger = logging.getLogger(__name__)


class AuthService:
    def __init__(self, users: UserRepository, firebase: FirebaseAuth) -> None:
        self.users = users
        self.firebase = firebase

    async def sign_in(self, identity: FirebaseIdentity) -> User:
        """The user for this identity, created on their first sign-in.

        The caller must have checked that the email is verified: that is what makes it
        safe to hand an existing account with the same email to a new Firebase user.
        """
        user = await self.users.get_by_firebase_uid(identity.uid)
        user = user or await self.users.get_by_email(identity.email)
        if user is None:
            return await self._create(identity)
        if not user.is_active:
            raise ForbiddenError("This account has been disabled")
        updated = await self.users.update(
            user.id,
            {
                "firebase_uid": identity.uid,
                "email": identity.email,
                "last_login_at": utcnow(),
            },
        )
        return updated or user

    async def logout_everywhere(self, user: User) -> None:
        """Sign out every device, including this one."""
        valid_from = await self.firebase.revoke_sessions(user.firebase_uid)
        await self.users.update(user.id, {"sessions_valid_from": valid_from})
        logger.info("User %s logged out everywhere", user.id)

    async def _create(self, identity: FirebaseIdentity) -> User:
        picture = identity.picture or ""
        try:
            user = await self.users.create(
                {
                    "firebase_uid": identity.uid,
                    "email": identity.email,
                    "username": None,  # they choose one when they set up their profile
                    "display_name": (identity.name or "").strip()[:40] or None,
                    "role": UserRole.USER.value,
                    "is_active": True,
                    "avatar_url": picture if picture.startswith("https://") else None,
                    "preferences": {},
                    "last_login_at": utcnow(),
                }
            )
        except DuplicateKeyError:
            # Two tabs signing in at once: the other request created the account.
            if existing := await self.users.get_by_firebase_uid(identity.uid):
                return existing
            raise ConflictError("Couldn't create the account, please try again") from None
        logger.info("New user: %s", user.id)
        return user
