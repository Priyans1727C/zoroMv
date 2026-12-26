"""Turns a verified Firebase identity into a zoroMv user, and ends sessions."""

import logging
from urllib.parse import urlsplit

from pymongo.errors import DuplicateKeyError

from app.common.utils import utcnow
from app.core.exceptions import ConflictError, ForbiddenError
from app.integrations.firebase import FirebaseAuth, FirebaseIdentity
from app.modules.users.models import User, UserRole
from app.modules.users.repository import UserRepository

logger = logging.getLogger(__name__)


def _google_picture(link: str | None) -> str | None:
    """The Google account picture. Other links are dropped: users can set this field in Firebase."""
    try:
        parts = urlsplit(link or "")
    except ValueError:
        return None
    is_google = parts.scheme == "https" and parts.netloc.endswith(".googleusercontent.com")
    return link if is_google else None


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
        try:
            updated = await self.users.update(
                user.id,
                {
                    "firebase_uid": identity.uid,
                    "email": identity.email,
                    "last_login_at": utcnow(),
                },
            )
        except DuplicateKeyError:  # they changed their email to one another account here has
            raise ConflictError("Another account already uses this email address") from None
        return updated or user

    async def logout_everywhere(self, user: User) -> None:
        """Sign out every device, including this one."""
        valid_from = await self.firebase.revoke_sessions(user.firebase_uid)
        await self.users.update(user.id, {"sessions_valid_from": valid_from})
        logger.info("User %s logged out everywhere", user.id)

    async def _create(self, identity: FirebaseIdentity) -> User:
        try:
            user = await self.users.create(
                {
                    "firebase_uid": identity.uid,
                    "email": identity.email,
                    "username": None,  # they choose one when they set up their profile
                    "display_name": (identity.name or "").strip()[:40] or None,
                    "role": UserRole.USER.value,
                    "is_active": True,
                    "avatar_url": _google_picture(identity.picture),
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
