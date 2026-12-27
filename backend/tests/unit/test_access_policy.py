"""zoroMv is guest-first: this test pins down exactly which routes need an account.

Browsing and watching must work without signing in. An account is only for the
user's own data. If you add a route, add it to one of the sets below: the test
fails until every route is classified, so access changes are always deliberate.
"""

from fastapi import FastAPI
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute

from app.modules.auth.dependencies import get_current_user, get_optional_user, require_admin

# Routes anyone can call. Signed-in users may get personalised results.
GUEST_ROUTES = {
    "GET /api/v1/health",
    "GET /api/v1/health/ready",
    "GET /api/v1/comments",
    "GET /api/v1/comments/recent",
    "GET /api/v1/comments/{comment_id}/replies",
    "GET /api/v1/tmdb/{endpoint}",
    "GET /api/v1/images/{size}/{file_name}",
    "GET /api/v1/notifications",
    "GET /api/v1/streaming/servers",
    "GET /api/v1/streaming/sources/{media_type}/{tmdb_id}",
    # Needs a Firebase sign-in, but not a zoroMv account yet: this is what creates it.
    "POST /api/v1/auth/session",
}

# Routes that store or return a user's own data.
ACCOUNT_ROUTES = {
    "GET /api/v1/users/me",
    "PATCH /api/v1/users/me",
    "GET /api/v1/users/me/preferences",
    "PATCH /api/v1/users/me/preferences",
    "GET /api/v1/me/history",
    "PUT /api/v1/me/history/{media_type}/{tmdb_id}",
    "POST /api/v1/me/history/import",
    "DELETE /api/v1/me/history/{media_type}/{tmdb_id}",
    "DELETE /api/v1/me/history",
    "GET /api/v1/me/library/status/{media_type}/{tmdb_id}",
    "GET /api/v1/me/library/{list}",
    "PUT /api/v1/me/library/{list}/{media_type}/{tmdb_id}",
    "DELETE /api/v1/me/library/{list}/{media_type}/{tmdb_id}",
    "POST /api/v1/comments",
    "PATCH /api/v1/comments/{comment_id}",
    "DELETE /api/v1/comments/{comment_id}",
    "POST /api/v1/comments/{comment_id}/like",
    "DELETE /api/v1/comments/{comment_id}/like",
    "POST /api/v1/comments/{comment_id}/report",
    "POST /api/v1/me/library/status",
    "PUT /api/v1/me/notifications/read",
    "POST /api/v1/auth/logout-all",
}

# Admin-only routes (role "admin"); a subset of account routes in spirit.
ADMIN_ROUTES = {
    "GET /api/v1/admin/streaming/servers",
    "POST /api/v1/admin/streaming/servers",
    "PATCH /api/v1/admin/streaming/servers/{key}",
    "DELETE /api/v1/admin/streaming/servers/{key}",
    "GET /api/v1/admin/stats",
    "GET /api/v1/admin/notifications",
    "POST /api/v1/admin/notifications",
    "PUT /api/v1/admin/notifications/{notification_id}",
    "DELETE /api/v1/admin/notifications/{notification_id}",
    "GET /api/v1/admin/users",
    "PATCH /api/v1/admin/users/{user_id}",
    "GET /api/v1/admin/comments",
    "GET /api/v1/admin/comments/reports",
    "POST /api/v1/admin/comments/{comment_id}/dismiss",
}


def _uses(dependant: Dependant, target: object) -> bool:
    return any(d.call is target or _uses(d, target) for d in dependant.dependencies)


def _routes(app: FastAPI) -> dict[str, Dependant]:
    """Map "METHOD /path" to each route's dependency tree.

    Recent FastAPI versions wrap included routers instead of flattening them into
    app.routes, so both shapes are handled. The assert stops this test from passing
    vacuously if a future version changes the layout again.
    """
    found: dict[str, Dependant] = {}
    for route in app.routes:
        if isinstance(route, APIRoute):
            entries = [(route.path_format, route.methods, route.dependant)]
        elif hasattr(route, "effective_route_contexts"):
            entries = [
                (c.path_format, c.methods, c.dependant) for c in route.effective_route_contexts()
            ]
        else:
            continue  # docs, openapi.json
        for path, methods, dependant in entries:
            for method in methods:
                found[f"{method} {path}"] = dependant

    expected = len(GUEST_ROUTES) + len(ACCOUNT_ROUTES) + len(ADMIN_ROUTES)
    assert len(found) >= expected, "route discovery broke"
    return found


def test_every_route_is_classified(app: FastAPI) -> None:
    unclassified = set(_routes(app)) - GUEST_ROUTES - ACCOUNT_ROUTES - ADMIN_ROUTES

    assert not unclassified, f"Add these to GUEST/ACCOUNT/ADMIN_ROUTES: {unclassified}"


def test_watching_never_requires_an_account(app: FastAPI) -> None:
    routes = _routes(app)
    locked = {name for name in GUEST_ROUTES if _uses(routes[name], get_current_user)}

    assert not locked, f"Guest routes must not depend on get_current_user: {locked}"


def test_personal_data_always_requires_an_account(app: FastAPI) -> None:
    routes = _routes(app)
    open_routes = {
        name
        for name in ACCOUNT_ROUTES
        if not _uses(routes[name], get_current_user) or _uses(routes[name], get_optional_user)
    }

    assert not open_routes, f"These routes must use CurrentUserDep: {open_routes}"


def test_admin_routes_require_the_admin_role(app: FastAPI) -> None:
    routes = _routes(app)
    unguarded = {name for name in ADMIN_ROUTES if not _uses(routes[name], require_admin)}

    assert not unguarded, f"These admin routes must depend on require_admin: {unguarded}"
