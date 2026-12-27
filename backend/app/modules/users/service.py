"""User business logic: profile and preferences of the signed-in user."""

from pymongo.errors import DuplicateKeyError

from app.core.exceptions import ConflictError, NotFoundError
from app.integrations.image_links import require_image
from app.modules.users.models import User, UserPreferences
from app.modules.users.repository import UserRepository
from app.modules.users.schemas import PreferencesUpdate, UserUpdate


class UserService:
    def __init__(self, repository: UserRepository) -> None:
        self.repository = repository

    async def update_profile(self, user: User, changes: UserUpdate) -> User:
        fields = changes.model_dump(mode="json", exclude_unset=True)
        if not fields:
            return user
        avatar = fields.get("avatar_url")
        if avatar and avatar != user.avatar_url:
            await require_image(avatar)
        try:
            return await self._update(user, fields)
        except DuplicateKeyError:  # username is the only unique field here
            raise ConflictError("That username is taken", details={"field": "username"}) from None

    async def update_preferences(self, user: User, changes: PreferencesUpdate) -> UserPreferences:
        values = changes.model_dump(exclude_unset=True)
        if not values:
            return user.preferences
        # Dotted paths update single fields without overwriting the rest of the object.
        updated = await self._update(user, {f"preferences.{k}": v for k, v in values.items()})
        return updated.preferences

    async def _update(self, user: User, fields: dict) -> User:
        updated = await self.repository.update(user.id, fields)
        if updated is None:  # deleted between authentication and now
            raise NotFoundError("User not found")
        return updated
