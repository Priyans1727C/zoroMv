"""A stand-in for Firebase, so tests can sign people in without the network."""

import time

from fastapi.testclient import TestClient

from app.core.exceptions import UnauthorizedError
from app.integrations.firebase import FirebaseIdentity


class FakeFirebase:
    def __init__(self) -> None:
        self.identities: dict[str, FirebaseIdentity] = {}
        self.revoked: list[str] = []
        self.revoke_time: int | None = None

    def token(
        self, name: str, /, *, verified: bool = True, auth_time: int | None = None, **extra
    ) -> str:
        """A new sign-in for `name`. Signing in twice gives two tokens for one uid."""
        token = f"token-{len(self.identities)}"
        self.identities[token] = FirebaseIdentity(
            uid=extra.pop("uid", f"uid-{name}"),
            email=f"{name}@example.com",
            email_verified=verified,
            auth_time=int(time.time()) if auth_time is None else auth_time,
            **extra,
        )
        return token

    async def verify(self, id_token: str) -> FirebaseIdentity:
        if id_token not in self.identities:
            raise UnauthorizedError("Invalid access token")
        return self.identities[id_token]

    async def revoke_sessions(self, uid: str) -> int:
        self.revoked.append(uid)
        return self.revoke_time or int(time.time())

    def close(self) -> None:
        pass


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def sign_up(client: TestClient, name: str) -> dict[str, str]:
    """Create an account through the API. Returns the headers that sign its requests."""
    headers = bearer(client.app.state.firebase.token(name, name=name))
    response = client.post("/api/v1/auth/session", headers=headers)
    assert response.status_code == 200, response.text
    return headers
