"""Firebase Authentication: checks ID tokens and ends sessions.

Firebase owns passwords, Google sign-in and the emails. This backend only trusts
its signed ID tokens. The SDK is synchronous (it fetches Google's public keys and
caches them), so calls run in a worker thread.
"""

import time
from dataclasses import dataclass

import firebase_admin
from firebase_admin import auth, credentials
from starlette.concurrency import run_in_threadpool

from app.core.config import Settings
from app.core.exceptions import ServiceUnavailableError, UnauthorizedError

CLOCK_SKEW_SECONDS = 5


@dataclass(frozen=True, slots=True)
class FirebaseIdentity:
    """Who an ID token belongs to."""

    uid: str
    email: str
    email_verified: bool
    auth_time: int  # when they last signed in (not when the token was refreshed)
    name: str | None = None
    picture: str | None = None


class FirebaseAuth:
    def __init__(self, settings: Settings) -> None:
        path = settings.firebase_credentials_file
        if not path.is_file():
            raise RuntimeError(
                f"Firebase service account key not found at {path}. Set FIREBASE_CREDENTIALS_FILE."
            )
        self._app = firebase_admin.initialize_app(credentials.Certificate(str(path)))

    def close(self) -> None:
        firebase_admin.delete_app(self._app)

    async def verify(self, id_token: str) -> FirebaseIdentity:
        try:
            claims = await run_in_threadpool(
                auth.verify_id_token,
                id_token,
                app=self._app,
                clock_skew_seconds=CLOCK_SKEW_SECONDS,
            )
        except auth.ExpiredIdTokenError:
            raise UnauthorizedError("Access token expired") from None
        except auth.CertificateFetchError:
            raise ServiceUnavailableError("Can't check sign-ins right now, try again") from None
        except (auth.InvalidIdTokenError, ValueError):
            raise UnauthorizedError("Invalid access token") from None

        email = claims.get("email")
        if not email:
            raise UnauthorizedError("This sign-in has no email address")
        return FirebaseIdentity(
            uid=claims["uid"],
            email=email.lower(),
            email_verified=claims.get("email_verified") is True,
            auth_time=int(claims["auth_time"]),
            name=claims.get("name"),
            picture=claims.get("picture"),
        )

    async def revoke_sessions(self, uid: str) -> int:
        """Stop every device from renewing its token. Returns the time sessions count from."""
        now = int(time.time())
        await run_in_threadpool(auth.revoke_refresh_tokens, uid, app=self._app)
        return now
