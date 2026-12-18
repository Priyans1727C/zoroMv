# zoroMv — Backend

FastAPI + MongoDB service for zoroMv. It proxies TMDB, serves streaming sources, and stores everything that belongs to a user: accounts, watch progress, library and comments.

> **Status:** Phase 0 foundation ✅ · Phase 1 TMDB proxy ✅ · Phase 2 streaming servers ✅ ·
> Phase 3 auth & users ✅ · Phase 4 continue watching ✅ · Phase 5 library ✅ · Phase 6 comments ✅. The frontend uses all of these
> (see the root README for its API client).
> Live endpoints: `/health`, `/tmdb/*`, `/images/*`, `/streaming/*`, `/auth/*`, `/users/me*`, `/me/history*`, `/me/library*`, `/comments*`.
> Full checklist: [../FEATURES.md](../FEATURES.md).

---

## Quick start

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env              # fill in real values
python -m scripts.check_connections   # verify MongoDB + TMDB (add --init-db on a fresh cluster)
uvicorn app.main:app --reload
```

- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc

To run MongoDB locally with Docker:

```bash
docker run -d --name zoromv-mongo -p 27017:27017 mongo:7
```

---

## Project structure

```
backend/
├── app/
│   ├── main.py                 # create_app(): middleware, routers, lifespan
│   ├── core/                   # cross-cutting concerns
│   │   ├── config.py           # Settings (pydantic-settings, reads .env)
│   │   ├── logging.py
│   │   ├── security.py         # argon2 passwords, JWT access tokens, refresh token hashing
│   │   ├── exceptions.py       # AppError + handlers
│   │   └── middleware.py
│   ├── db/
│   │   ├── mongo.py            # client lifecycle, get_database()
│   │   ├── collections.py      # collection name constants
│   │   └── indexes.py          # ensure_indexes() at startup
│   ├── api/
│   │   ├── router.py           # mounts module routers under /api/v1
│   │   ├── deps.py             # shared dependencies (settings, db, TMDB client)
│   │   └── health.py           # /health, /health/ready
│   ├── common/
│   │   ├── cache.py            # in-memory TTL + LRU cache
│   │   ├── rate_limit.py       # per-IP fixed-window limiter
│   │   ├── pagination.py       # PageParams, paginate()
│   │   ├── schemas.py          # APIModel, Page[T], ErrorResponse
│   │   ├── types.py            # PyObjectId, MediaType
│   │   └── utils.py            # utcnow(), slugify()
│   ├── integrations/
│   │   └── tmdb/client.py      # TMDB API + image client: key, retries, cache, coalescing
│   └── modules/                # one folder per feature
│       ├── catalog/            # ✅ TMDB proxy: router.py + service.py (allowlist, validation, TTLs)
│       ├── auth/               # ✅ register/login/refresh/logout, CurrentUserDep, AdminOnly
│       ├── users/              # ✅ profile + preferences
│       ├── streaming/          # ✅ embed servers: models, providers (defaults), repository, service
│       ├── history/            # ✅ continue watching + guest import
│       ├── library/            # ✅ My List + Favourites
│       └── comments/           # ✅ comments, replies, likes, community feed
├── tests/
│   ├── conftest.py             # settings, app, client fixtures
│   ├── unit/                   # no network: fake db, mocked TMDB
│   └── integration/            # real MongoDB + TMDB (marked `integration`)
├── scripts/
│   ├── check_connections.py    # verify MongoDB + TMDB from .env
│   ├── sync_streaming_servers.py  # push built-in servers into MongoDB
│   └── seed.py                 # (planned) sample data
├── .env.example
└── pyproject.toml
```

### Inside a feature module

Each module follows the same layout. A request moves through the layers in one direction:

```
router.py  →  service.py  →  repository.py  →  MongoDB
   │              │
schemas.py     integrations/ (e.g. TMDB)
```

| File | Responsibility |
|------|----------------|
| `router.py` | HTTP only: parse input, call the service, return a schema. No database access. |
| `schemas.py` | Pydantic request/response models: the API contract. |
| `service.py` | Business rules. Raises `AppError` subclasses, never `HTTPException`. |
| `repository.py` | The only place that talks to a Mongo collection. |
| `models.py` | Shape of the stored document (can differ from the API schema). |

Modules without their own data skip `repository.py` and `models.py`. `catalog` also has no
`schemas.py`, because it returns TMDB's JSON unchanged.

---

## Conventions

- **Async everywhere.** Use PyMongo's `AsyncMongoClient` and `httpx.AsyncClient`. Never make blocking calls in a route.
- **Settings only through `core/config.py`.** Don't call `os.getenv` anywhere else.
- **IDs.** Mongo `_id` is an `ObjectId` in the database and a string in the API (`common/types.py`).
- **Errors.** Services raise domain errors (`NotFoundError`, `ConflictError`, ...). `core/exceptions.py` turns them into one error shape:
  ```json
  { "error": { "code": "not_found", "message": "Comment not found" } }
  ```
- **Timestamps.** Store them in UTC: `created_at` and `updated_at` on every document.
- **Pagination.** Use `page` + `limit` (`common/pagination.py`) for our own lists and a cursor for feeds (comments). TMDB responses keep TMDB's own `page` / `total_pages`.
- **Style.** Run `ruff check . && ruff format .` before committing.

---

## Access model: guest-first

Watching never requires an account. Accounts only store a user's own data
(history, favourites, comments, preferences). Every route is one of three kinds:

| Kind | Dependency | Guest | Examples |
|------|-----------|-------|----------|
| Guest route | none, or `OptionalUserDep` | ✅ allowed. `OptionalUserDep` gives `None` | `/tmdb/*`, `/images/*`, `/streaming/*`, `/auth/*`, `GET /comments*` |
| Account route 🔒 | `CurrentUserDep` | ❌ `401 unauthorized` | `/users/me*`, `/me/history*`, `/me/library*`, writing/liking/reporting comments, `/auth/password`, `/auth/logout-all` |
| Admin route 🛡 | `AdminOnly` / `require_admin` | ❌ `401` (guest) / `403` (user) | `/admin/*` |

- `OptionalUserDep` personalises guest routes for signed-in users. Example: `/streaming/*` lists the
  user's `default_server` first. A token that is present but invalid or expired is a **401**, not a
  quiet fall-back to guest, so the frontend knows to refresh it.
- [`tests/unit/test_access_policy.py`](tests/unit/test_access_policy.py) lists every route as guest,
  account or admin. It fails when a new route isn't listed, when a guest route depends on
  `get_current_user`, when an account route doesn't, or when an admin route doesn't depend on `require_admin`. **Adding a route means adding it there.**
- Guest data stays in the browser (localStorage). After sign-up or login the frontend imports it
  (preferences through `PATCH /users/me/preferences`, history through `POST /me/history/import`).

---

## API overview (v1)

Base path: `/api/v1`. 🔒 = account route (requires `Authorization: Bearer <access_token>`). 🛡 = admin only. Everything else works for guests.

| Area | Method & path |
|------|---------------|
| Health | `GET /health` · `GET /health/ready` |
| Auth | `POST /auth/register` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · 🔒 `POST /auth/password` · 🔒 `POST /auth/logout-all` (see below) |
| Users 🔒 | `GET/PATCH /users/me` · `GET/PATCH /users/me/preferences` (see below) |
| TMDB proxy | `GET /tmdb/{endpoint}` · `GET /images/{size}/{file}` (see below) |
| Streaming | `GET /streaming/servers` · `GET /streaming/sources/{media_type}/{tmdb_id}` (see below) |
| History 🔒 | `GET /me/history` · `PUT/DELETE /me/history/{media_type}/{tmdb_id}` · `DELETE /me/history` · `POST /me/history/import` (see below) |
| Library 🔒 | `GET /me/library/{list}` · `PUT/DELETE /me/library/{list}/{media_type}/{tmdb_id}` · `GET /me/library/status/{media_type}/{tmdb_id}` · `POST /me/library/status` (see below) |
| Comments | `GET /comments` · `GET /comments/recent` · `GET /comments/{id}/replies` (guests) · 🔒 `POST /comments` · 🔒 `PATCH/DELETE /comments/{id}` · 🔒 `POST/DELETE /comments/{id}/like` · 🔒 `POST /comments/{id}/report` (see below) |
| Admin 🛡 | `GET/POST /admin/streaming/servers` · `PATCH/DELETE /admin/streaming/servers/{key}` · `GET /admin/comments/reports` · `POST /admin/comments/{id}/dismiss` (see below) |

`media_type` is `movie` or `tv`. The full contract is in Swagger at `/docs`.

### TMDB proxy

The frontend calls TMDB through the backend exactly as it would call TMDB directly, minus
the api key. Responses are TMDB's own JSON, byte for byte.

| Instead of | Call |
|------------|------|
| `https://api.themoviedb.org/3/movie/550?language=en-US` | `/api/v1/tmdb/movie/550?language=en-US` |
| `https://api.themoviedb.org/3/search/multi?query=dune&page=2` | `/api/v1/tmdb/search/multi?query=dune&page=2` |
| `https://image.tmdb.org/t/p/w500/abc.jpg` | `/api/v1/images/w500/abc.jpg` |

What the proxy adds on top of a plain pass-through:

- **Read-only allowlist.** Only public roots are forwarded: `movie`, `tv`, `search`, `trending`, `discover`, `genre`, `person`, `collection`, `configuration`, `find`, `keyword`, `company`, `network`, `certification`, `review`, `watch`. Anything that acts on a TMDB account (`account`, `authentication`, `list`, `guest_session`) returns 404.
- **Validation.** Path segments may contain only letters, digits, `_` and `-` (no `..`). At most 20 query params, each up to 500 characters.
- **Credentials.** `api_key`, `session_id` and `guest_session_id` sent by the client are dropped, and the server key is added. If TMDB rejects our key (401), the caller gets a generic 502 and the server logs a critical error.
- **Caching.** Successful responses are cached in memory for 1 h (`CATALOG_CACHE_TTL_SECONDS`), `search/*` for 5 min and `trending/*` for 15 min. Concurrent identical requests share one upstream call. Response headers: `X-Cache: HIT|MISS` and a matching `Cache-Control`. Errors are never cached.
- **Resilience.** Requests are retried up to 3 times on 429, 5xx and network errors, with backoff that honours `Retry-After`. Images are retried on network errors. If TMDB can't be reached, the response is `502 upstream_error`.
- **Images.** Streamed, never buffered in memory. `size` must be a TMDB size (`w92`…`w1920`, `h632`, `original`, `w227_and_h127_face`). The file must be `.jpg`, `.jpeg`, `.png`, `.webp` or `.svg`. Responses carry `Cache-Control: public, max-age=31536000, immutable` because TMDB file names change whenever an image changes.

### Streaming servers

Embed providers live in the `streaming_servers` collection. The 7 built-in ones
(`app/modules/streaming/providers.py`) are inserted the first time the app starts on an
empty collection.

```
GET /api/v1/streaming/servers
[{"key": "videasy", "name": "Videasy", "category": "sub", "latency_ms": 31}, ...]

GET /api/v1/streaming/sources/tv/1399?season=1&episode=1          (all enabled servers)
GET /api/v1/streaming/sources/movie/550?server=vidfast            (one server)
{"media_type": "tv", "tmdb_id": 1399, "season": 1, "episode": 1,
 "sources": [{"server": "videasy", "name": "Videasy", "category": "sub",
              "url": "https://player.videasy.net/tv/1399/1/1?color=2dd4bf&autoPlay=true"}, ...]}
```

- `tv` requires both `season` and `episode`; `movie` must send neither (`400` otherwise).
  An unknown or disabled `server` returns `404`.
- URL templates stay on the server; clients only ever get finished URLs.
- The enabled list is cached for 60 s per process, so a database edit shows up within a minute.
- Open to guests. If the request carries a valid access token and the user has set
  `preferences.default_server`, that server comes first in both endpoints (unless it's disabled).

**Managing servers.** Admins use `/admin/streaming/servers` (or the frontend's `/admin` page):

```
GET    /api/v1/admin/streaming/servers           all servers, disabled too, with templates
POST   /api/v1/admin/streaming/servers           {"key","name","category","movie_url_template","tv_url_template","enabled","priority"} -> 201 (409 if the key exists)
PATCH  /api/v1/admin/streaming/servers/{key}     only the fields sent change; the result is re-validated (bad template -> 400)
DELETE /api/v1/admin/streaming/servers/{key}     204 (404 if absent)
```

Every write clears the 60 s server cache, so viewers see the change on their next request.
The same tasks by hand, without the API:

| Task | How |
|------|-----|
| Hide a server | `PATCH {"enabled": false}`, or set it on the document. Prefer this to deleting: deleted defaults come back with the sync script. |
| Reorder | `PATCH {"priority": n}` (lower shows first). |
| Add a server | Add it to `DEFAULT_SERVERS` in `providers.py` and run `python -m scripts.sync_streaming_servers`, or insert a document by hand. |
| Reset to code defaults | `python -m scripts.sync_streaming_servers --overwrite` |

Templates must be `https://` URLs. Movie templates use exactly `{id}`; TV templates use
`{id}`, `{season}` and `{episode}`. Placeholders are filled by plain text substitution.
A document that breaks these rules is skipped with a warning in the log, not served.

### Auth

Two tokens, each kept where it is safest:

| | Access token | Refresh token |
|---|---|---|
| What | Signed JWT (`sub`, `role`, `exp`, ...) | 256-bit random string |
| Lifetime | 15 min (`ACCESS_TOKEN_EXPIRE_MINUTES`) | 7 days (`REFRESH_TOKEN_EXPIRE_DAYS`), renewed on each refresh |
| Where the client keeps it | In memory (JS variable / Redux), **not** localStorage | httpOnly cookie `zoromv_refresh`, path `/api/v1/auth`. JS can't read it. |
| How it's sent | `Authorization: Bearer <token>` | Automatically by the browser, to `/auth/*` only |
| Server stores | Nothing | SHA-256 hash in `refresh_tokens` |

```
POST /auth/register  {"email","username","password","display_name"?}   -> 201 TokenOut + cookie
POST /auth/login     {"email","password"}                              -> 200 TokenOut + cookie
POST /auth/refresh   (cookie)                                          -> 200 TokenOut + new cookie
POST /auth/logout    (cookie)                                          -> 204, cookie cleared
POST /auth/password  🔒 {"current_password","new_password"}           -> 200 TokenOut + new cookie
POST /auth/logout-all 🔒                                               -> 204, cookie cleared

TokenOut = {"access_token": "...", "token_type": "bearer", "expires_in": 900, "user": {...}}
```

**Frontend flow** (guest by default, never force a login to watch):
1. On app load, call `POST /auth/refresh`. A 200 means the user is still signed in; a 401 means
   stay in guest mode quietly. Don't redirect to a login page.
2. Keep `access_token` in memory and send it on protected calls.
3. On a `401` from a protected call, call `/auth/refresh` once and retry. If that fails too, sign out.
4. Every `/auth/*` request needs `withCredentials: true` (axios) / `credentials: "include"` (fetch),
   or the cookie won't be sent or stored.

**Rules worth knowing:**
- Each login starts a *session family*. Refreshing rotates the token. Replaying an already-used token
  revokes the whole family (it was likely stolen), so that device must log in again. Tokens reused
  within 10 s of rotation only get a 401, so two tabs refreshing together don't log the user out.
- Unknown email and wrong password return the same 401 message after the same amount of work.
- `CurrentUserDep` reloads the user on every request, so disabling an account takes effect immediately.
- Usernames: 3–30 of `a-z 0-9 _`, stored lowercase. Emails are stored lowercase. Passwords: 8–128 characters.
- Rate limits per client IP: register 5/hour, login 10/minute, refresh 30/minute. Over the limit you get
  `429 rate_limited` with `Retry-After`.
- **Change password** checks the current one (wrong → `400` with `details.field = "current_password"`;
  same as before → `400`), then signs out **every** device and returns a fresh session for this one.
  Limited to 5 per 15 minutes per account.
- **Log out everywhere** revokes every refresh token of the account, this device included.
- **Session version.** Each user has `session_version`; access tokens carry it as the `sv` claim.
  Both actions above increase it, so access tokens already handed out stop working at once
  (`401 "Session ended, please sign in again"`) instead of living out their 15 minutes.
- Admins: set `role: "admin"` on the user document (the user signs in again to get it in their token).
  Guard routes with `dependencies=[AdminOnly]`.

```python
from app.modules.auth.dependencies import AdminOnly, CurrentUserDep, OptionalUserDep


@router.get("/me/history")  # account route: guests get 401
async def history(user: CurrentUserDep): ...


@router.get("/comments")  # guest route: user is None for guests
async def comments(user: OptionalUserDep): ...


@router.post("/admin/thing", dependencies=[AdminOnly])
async def admin_thing(): ...
```

### Continue watching

Account routes. Guests keep history in localStorage, and it is merged in once they sign in.

```
PUT  /api/v1/me/history/tv/94605
     {"title": "Arcane", "poster_path": "/fqldf2t8ztc9aiwn3k6mlX3tvRT.jpg", "year": 2021,
      "genres": ["Animation"], "season": 1, "episode": 2, "server": "vidfast"}
  -> the stored item, now at the top of the list

GET  /api/v1/me/history?limit=20          newest first (default and max 50)
DELETE /api/v1/me/history/movie/550       one title (204, even if absent)
DELETE /api/v1/me/history                 everything

POST /api/v1/me/history/import
     {"items": [{"media_type": "movie", "tmdb_id": 550, "title": "Fight Club",
                 "last_watched_at": 1766050000000}, ...]}
  -> {"imported": 1, "skipped_older": 0, "invalid": [{"index": 3, "errors": ["..."]}]}
```

- One entry per title: watching another episode updates the show's entry and moves it to the top.
- The list keeps the 50 most recent titles; older ones are deleted automatically.
- `season` + `episode` are required for `tv` and rejected for `movie` (`400`), the same rule as `/streaming/sources`.
- `poster_path` is TMDB's file path (`/abc.jpg`), not a URL. Show it with `/api/v1/images/w342{poster_path}`.
  The frontend does this in `src/api/images.js` (`posterPathFromUrl`), which also converts older localStorage entries.
- **Import rules:** per title, the more recent watch wins (account or local). Repeated titles collapse
  to the newest. `last_watched_at` accepts ISO 8601 or epoch milliseconds (`Date.now()`); a time without
  a timezone means UTC, and future times are clamped to now. Bad items don't fail the request: they are
  skipped and listed in `invalid` by index. Up to 50 items per call.
- Mapping a current localStorage item: `{id → tmdb_id, mediaType → media_type, title, year, genres,
  season, episode, lastWatched → last_watched_at, posterUrl → poster_path}`.

### My List and Favourites

Account routes; `{list}` is `watchlist` (shown as "My List") or `favourites`. Guests get `401`,
and the frontend sends them to sign in.

```
PUT    /api/v1/me/library/watchlist/movie/550
       {"title": "Fight Club", "poster_path": "/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg",
        "year": 1999, "genres": ["Drama"], "rating": 8.4}
  -> the saved item (200)

GET    /api/v1/me/library/watchlist?page=1&limit=20&media_type=movie
  -> {"items": [...], "page": 1, "limit": 20, "total": 1, "total_pages": 1}   newest first

GET    /api/v1/me/library/status/movie/550   -> {"watchlist": true, "favourites": false}
POST   /api/v1/me/library/status   {"items": [{"media_type": "movie", "tmdb_id": 550}, ...]}   (1–100)
  -> [{"media_type": "movie", "tmdb_id": 550, "watchlist": true, "favourites": false}, ...]   same order, duplicates once
DELETE /api/v1/me/library/favourites/tv/94605   (204, even if absent)
```

- Adding is idempotent: saving a title again refreshes its snapshot and keeps its original `added_at` (its place in the list).
- Each item stores a snapshot (title, poster path, year, genres, rating), so list pages need no TMDB calls.
  Same rules as history: `poster_path` is a TMDB file path, never a URL.
- Each list holds up to 1000 titles; adding a new one to a full list is `409 conflict`.
- `media_type` filter is optional; pages use the shared `page`/`limit` parameters (limit ≤ 100).
- The batch status call is for grids of poster cards: the frontend collects the cards rendered in the
  same ~10 ms and asks once (`loadLibraryStatus` in `libraryService.js`).

### Comments

Everyone reads; signed-in users write, reply and like. Reads by a signed-in user also
return `liked_by_me` and `is_mine` for each comment.

```
GET  /api/v1/comments?media_type=movie&tmdb_id=550&sort=newest|top&limit=20&cursor=...
     (add season + episode for one TV episode's comments; leave them out for the whole title)
  -> {"items": [comment, ...], "next_cursor": "..." | null}

GET  /api/v1/comments/{id}/replies?cursor=...      replies, oldest first
GET  /api/v1/comments/recent?sort=newest|top        community feed across titles

POST /api/v1/comments
     {"media_type": "movie", "tmdb_id": 550, "text": "...", "spoiler": false,
      "title": "Fight Club", "parent_id": "<id to reply to>"}
  -> the comment (201)

PATCH  /api/v1/comments/{id}  {"text": "...", "spoiler": true}   author only
DELETE /api/v1/comments/{id}                                     author or admin (204)
POST   /api/v1/comments/{id}/like  ·  DELETE /api/v1/comments/{id}/like  -> {"liked", "like_count"}
POST   /api/v1/comments/{id}/report  {"reason": "spam|harassment|hate|spoiler|other", "note"?}  -> {"reported": true}
```

Each comment carries `author` (`id`, `username`, `display_name`, `avatar_url`), `like_count`,
`reply_count`, `created_at`, `edited_at`, `spoiler`, `is_deleted` and the `title` snapshot.

- **Threads are one level deep.** Replying to a reply attaches to the same root comment
  (the client prefills `@username`). A reply must be on the same title/episode as its root.
- **Paging** uses an opaque `next_cursor` (stable while new comments arrive); a bad cursor is `400`.
- **Soft delete.** A deleted comment with replies stays as a placeholder (`is_deleted: true`, empty
  text, no author) so the thread survives; otherwise it disappears. Deleting twice is fine.
- **Likes** are idempotent (unique `(comment_id, user_id)`); you can't like a deleted comment (`404`).
- **Text rules:** 1–2000 characters after trimming; control characters removed, 3+ blank lines
  collapsed; at most 3 links (spam guard).
- **Profanity** is masked when saved (`fuck` → `f***`), keeping the first letter. Whole words and
  their endings only, so "Scunthorpe" or "class" are untouched. The list is `BLOCKED_WORDS` in
  `comments/moderation.py`.
- **Rate limits** are per account: 10 posts/min, 120 likes/min, 20 reports/hour (`429` + `Retry-After`).
- **Reports.** One per user per comment (again is a no-op); you can't report your own (`400`).
  Listings return `reported_by_me`. At **5 reports** a comment is hidden from everyone until an admin
  looks at it.
- **Moderation (🛡):** `GET /admin/comments/reports?limit=` lists reported comments, most reported
  first, with `report_count`, `hidden`, `reasons` (`{"spam": 3}`) and `author_id`.
  `POST /admin/comments/{id}/dismiss` keeps the comment (clears reports, unhides it);
  `DELETE /comments/{id}` removes it.
- **Community feed:** top-level, non-spoiler, not deleted. `top` ranks the last 30 days by likes.

### Users

- `PATCH /users/me`: `display_name` (1–40 characters, trimmed) and `avatar_url` (https only, `null` removes it). Unknown fields → 422.
- `GET/PATCH /users/me/preferences`: `language` (`en` or `en-US` format), `autoplay_next_episode`,
  `preferred_audio` (`sub`/`dub`), `default_server` (a streaming server `key`). PATCH changes only
  the fields you send.

---

## Data model (MongoDB)

| Collection | Key fields | Indexes |
|------------|-----------|---------|
| `users` | email, username, display_name, password_hash, role, is_active, avatar_url, preferences, session_version, last_login_at | unique `email`, unique `username` |
| `streaming_servers` | key, name, category, movie_url_template, tv_url_template, enabled, priority, latency_ms | unique `key`, `(enabled, priority)` |
| `refresh_tokens` | user_id, family_id, token_hash, expires_at, revoked_at, replaced_by, user_agent, ip | unique `token_hash`, `family_id`, `user_id`, TTL on `expires_at` |
| `watch_history` | user_id, media_type, tmdb_id, title, poster_path, year, genres, season, episode, server, position_seconds, duration_seconds, last_watched_at | unique `(user_id, media_type, tmdb_id)`, `(user_id, last_watched_at desc)` |
| `library_items` | user_id, list (`watchlist`/`favourites`), media_type, tmdb_id, title, poster_path, year, genres, rating, added_at, updated_at | unique `(user_id, list, media_type, tmdb_id)`, `(user_id, list, added_at desc)`, `(user_id, media_type, tmdb_id)` |
| `comments` | media_type, tmdb_id, season, episode, parent_id, user_id, title, text, spoiler, like_count, reply_count, report_count, hidden, created_at, edited_at, deleted_at | `title_newest`, `title_top` (per title/episode/parent), `(parent_id, created_at)` for replies and feed, `user_id`, `report_count desc` (moderation queue) |
| `comment_likes` | comment_id, user_id, created_at | unique `(comment_id, user_id)`, `(user_id, comment_id)` |
| `comment_reports` | comment_id, user_id, reason, note, created_at | unique `(comment_id, user_id)`, `(user_id, created_at)` |

---

## Configuration

All settings are read from environment variables (or `.env`). [`.env.example`](.env.example) lists every variable with its default.

| Variable | Purpose |
|----------|---------|
| `MONGODB_URI`, `MONGODB_DB_NAME` | Database connection |
| `JWT_SECRET_KEY` | Signs access tokens. At least 32 characters; startup fails in production if it's still the placeholder. |
| `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS` | Token lifetimes (1–60 min, 1–90 days) |
| `REFRESH_COOKIE_SECURE` | `true` in production (HTTPS). `false` for plain-http local dev. |
| `REFRESH_COOKIE_SAMESITE` | `lax` when frontend and API share a site (e.g. both on `localhost`); `none` if they're on different sites (requires secure) |
| `TMDB_API_KEY`, `TMDB_BASE_URL` | TMDB access. Stays on the server. Use `https://api.tmdb.org/3`: some ISPs (e.g. in India) block `api.themoviedb.org`. |
| `TMDB_IMAGE_BASE_URL` | TMDB image CDN used by `/images` |
| `CATALOG_CACHE_TTL_SECONDS` | Default cache time for TMDB responses (search and trending use shorter fixed times) |
| `CORS_ORIGINS` | Allowed frontend origins |

---

## Testing

```bash
pytest                        # everything
pytest -m "not integration"   # unit only: no database or network
pytest -m integration         # real MongoDB + real TMDB
ruff check . && ruff format --check .
```

- **Unit tests** build the app with `create_app()` and never touch the network. The database
  is swapped for fakes through `app.dependency_overrides`, and TMDB is replaced by an
  `httpx.MockTransport`.
- **Integration tests** run the real lifespan against `<MONGODB_DB_NAME>_test` (dropped
  afterwards) and call the live TMDB API and image CDN through the proxy.

| File | Covers |
|------|--------|
| `unit/test_health.py` | liveness, readiness (db up/down), request id header |
| `unit/test_errors.py` | error format for app errors, crashes, validation, unknown routes |
| `unit/test_common.py` | `PyObjectId`, pagination, `slugify` |
| `unit/test_tmdb_client.py` | key injection, caching, retries (API + images), coalescing, 401 handling |
| `unit/test_catalog_routes.py` | proxy passthrough, allowlist, validation, image streaming |
| `unit/test_security.py` | password hashing, JWT validation (expired, tampered, alg=none, wrong type), `sv` session-version claim, config safety checks |
| `unit/test_rate_limit.py` | limits, separate keys, window reset, `Retry-After` |
| `unit/test_auth_service.py` | register/login rules, rotation, reuse detection, grace window, logout, disabled users, change password, log out everywhere |
| `unit/test_streaming_models.py` | template validation, URL building, default servers |
| `unit/test_streaming_routes.py` | server list, sources, param rules, caching, seeding, guest vs preferred server |
| `unit/test_comments.py` | text cleaning, episode scope, cursors, reply flattening, author/admin rules, soft delete, idempotent likes, profanity mask, reports + auto-hide, admin queue/dismiss |
| `unit/test_library_service.py` | idempotent add, status per list (single + batch), isolation, paging/filter, full-list 409, snapshot validation |
| `unit/test_history_service.py` | record/update/cap, isolation, import merge (newest wins, duplicates, invalid items, timestamps) |
| `unit/test_access_policy.py` | every route classified guest/account/admin; watching never needs an account; admin routes need the admin role |
| `integration/test_startup.py` | app boots, Mongo ready, indexes created, servers seeded |
| `integration/test_auth_flow.py` | register → login → /users/me → preferences; refresh rotation, reuse, logout; 429 |
| `integration/test_comments_flow.py` | guest read / 401 write, paging, likes + top sort, threads, edit/delete rules, feed, episode scope |
| `integration/test_library_flow.py` | guest 401, add → list → status → remove, user isolation, unknown list / bad snapshot |
| `integration/test_account_admin_flow.py` | change password and log out everywhere kill old access + refresh tokens; report → auto-hide → admin queue → dismiss; admin server CRUD + 403 for users; batch library status |
| `integration/test_history_flow.py` | guest 401, record → list → import → delete → clear, user isolation, 50 cap |
| `integration/test_tmdb_live.py` | real TMDB data and a real poster through the proxy |

---

## Request lifecycle

Every request gets an `X-Request-ID` (an incoming one is reused). The ID appears on every
log line written while the request is handled, and in the response headers.
Responses also carry `X-Process-Time-Ms`.

```
2026-12-18 17:00:27 INFO    [de21ac582bb24052] app.request: GET /api/v1/health/ready -> 200 (106.8 ms)
```

On startup the app connects to MongoDB (it fails fast if the cluster is unreachable),
creates indexes, seeds the default streaming servers if that collection is empty, and opens
one shared TMDB client. On shutdown it closes both. In production (`APP_ENV=production`)
`/docs`, `/redoc` and the OpenAPI schema are turned off.

---

## Troubleshooting

| Symptom | Cause / fix |
|---------|-------------|
| `SSL handshake failed ... TLSV1_ALERT_INTERNAL_ERROR` on startup | Your IP isn't on the Atlas allow list (common when a mobile or ISP IP changes). Atlas → Network Access → add your current IP. |
| TMDB requests time out, but other sites load | Your ISP blocks `api.themoviedb.org`. Keep `TMDB_BASE_URL=https://api.tmdb.org/3`. |
| `/api/v1/tmdb/...` returns `502 upstream_error` | TMDB is unreachable, or `TMDB_API_KEY` is wrong (look for a `CRITICAL` log line). |
| `/streaming/servers` returns `[]` | Every server is disabled, or the collection was emptied after startup. Run `python -m scripts.sync_streaming_servers`. |
| A server is missing from the list | Its document failed validation; look for `Skipping invalid streaming server` in the log. |
| Login works but `/auth/refresh` always says "Missing refresh token" | The cookie isn't being sent. Use `withCredentials: true`; check `REFRESH_COOKIE_SECURE` (must be `false` on plain http) and `REFRESH_COOKIE_SAMESITE` (`none` + secure across sites). |
| Everyone shares one rate limit in production | The app sees the proxy's IP. Run uvicorn with `--proxy-headers --forwarded-allow-ips=<proxy ip>`. |
| Startup fails with `No replica set members match selector "Primary()"` | The Atlas cluster briefly has no primary (election or maintenance, common on the free tier). Wait a minute and start again. A ping can still succeed meanwhile. |
| Check both connections quickly | `python -m scripts.check_connections` |

---

## Keeping docs in sync

When a change adds or alters an endpoint, collection or setting, update this README (API overview, data model, configuration) and tick the matching box in [FEATURES.md](../FEATURES.md) in the same commit.
