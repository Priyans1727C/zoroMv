# zoroMv — Feature Checklist

Progress tracker for the backend and its integration with the frontend.
Update this file in the same commit as the code that changes a box.

**Legend:** `[x]` done · `[~]` in progress · `[ ]` not started · 🔒 needs an account · 🛡 admin only
**Last updated:** 2026-12-18 (Phases 0–6 complete except items blocked on an email provider, embed progress events, or your Cloudflare account; Phase 7 not started)

---

## Access model: guest-first

Anyone can browse, search and **watch** movies and series without an account.
An account exists only to **store the user's own data**.

| Feature | Guest | Signed in |
|---------|:-----:|:---------:|
| Browse, search, details, trailers (TMDB proxy) | ✅ | ✅ |
| Watch: server list and embed URLs | ✅ | ✅ (preferred server first) |
| Continue watching | ✅ this browser only (localStorage) | ✅ synced to the account |
| Player/UI preferences | ✅ this browser only (localStorage) | ✅ saved to the account |
| Read comments | ✅ | ✅ (+ which ones I liked) |
| Post, edit, like comments | ❌ prompt to sign in | ✅ |
| Favourites and My List | ❌ prompt to sign in | ✅ |

Rules every phase follows:
- A new endpoint is either a **guest route** (`OptionalUserDep` or no user at all) or an
  **account route** (`CurrentUserDep`). `tests/unit/test_access_policy.py` lists each route
  and fails if one is unclassified, or if a guest route starts requiring an account.
- Guest data lives in the browser. On sign-up or login the frontend **imports** it into
  the account, then clears the local copy.

---

## Progress at a glance

| Phase | Area | Status |
|------:|------|--------|
| 0 | Project foundation | ✅ Done |
| 1 | Catalog (TMDB proxy) | ✅ Done (Cloudflare worker can be retired) |
| 2 | Streaming servers | ✅ Done |
| 3 | Auth & users | 🟡 Sign in/up/out done; Profile & Settings pages pending |
| 4 | Continue watching | ✅ Done (playback position waits on embed support) |
| 5 | Library (My List / Favourites) | ✅ Done |
| 6 | Comments & community | ✅ Done (moderation tools later) |
| 7 | Hardening & deployment | ⚪ Not started |
| 8 | Anime, manga & novels | ⚪ Planned |

---

## Phase 0 — Project foundation

- [x] Production directory structure (`backend/app/...`)
- [x] `pyproject.toml` with runtime and dev dependencies
- [x] `.env.example` documenting every setting
- [x] `core/config.py` — typed settings via `pydantic-settings`
- [x] `scripts/check_connections.py` — verifies MongoDB Atlas + TMDB from `.env`
- [x] MongoDB Atlas cluster connected, `zoromv` database created
- [x] `core/logging.py` — log format, request id in every log line
- [x] `core/exceptions.py` — `AppError` hierarchy + JSON error handlers
- [x] `core/middleware.py` — CORS, request id, response timing
- [x] `db/mongo.py` — async client opened/closed in app lifespan
- [x] `db/indexes.py` — index creation on startup
- [x] `main.py` — app factory (`create_app()`)
- [x] `api/router.py` — versioned `/api/v1` router
- [x] `GET /health` (liveness) and `GET /health/ready` (pings MongoDB)
- [x] `common/` — pagination params, paginated response, `PyObjectId`
- [x] Ruff + pytest wired up (20 tests: unit + Atlas integration)

## Phase 1 — Catalog (TMDB proxy)

Moves every TMDB call off the browser so the API key is no longer shipped in the frontend bundle.
Two passthrough endpoints replace the Cloudflare worker: the frontend calls them exactly as it
called TMDB, minus the key, and gets TMDB's responses unchanged.

- [x] `integrations/tmdb/client.py` — shared `httpx` clients for API + image CDN, timeout, api key injection
- [x] Retries on 429 / 5xx / network errors (honours `Retry-After`, max 3 attempts)
- [x] In-memory TTL + LRU cache (`common/cache.py`), 1 h default, 5 min search, 15 min trending
- [x] Request coalescing: identical concurrent requests share one TMDB call
- [x] `GET /tmdb/{endpoint}?{params}` — read-only TMDB v3 passthrough
  - [x] Allowlist of public endpoint roots (`movie`, `tv`, `search`, `trending`, `discover`, ...); account/auth/list blocked
  - [x] Strict path validation (no `..`, encoded tricks, or uppercase), param count/length limits
  - [x] Client-sent `api_key` / `session_id` stripped; TMDB 401 hidden from the caller
  - [x] `Cache-Control` + `X-Cache: HIT|MISS` headers; errors are `no-store`
- [x] `GET /images/{size}/{file}` — streamed image passthrough, 1-year immutable cache header
- [x] Unit tests with a mocked TMDB + live integration tests (API and image)
- [x] **Frontend:** `src/api/axios.js` points to `/api/v1/tmdb`; `api_key` and `VITE_TMDB_*` removed (key no longer in the bundle)
- [x] **Frontend:** mappers build image URLs with `tmdbImage()` (`src/api/images.js`) → `/api/v1/images/...`
- [ ] **Your action (Cloudflare dashboard):** retire the Cloudflare worker — the app no longer calls it; delete it and rotate the TMDB key it holds. Can't be done from this repo.

## Phase 2 — Streaming servers

Moves the hardcoded server list out of `frontend/src/mockData/playesHelper.js`. Servers now
live in MongoDB, so they can be added, disabled or reordered without a code change.

- [x] `streaming/models.py` — `StreamingServer` document: key, name, category (`sub`/`dub`/`all`), priority, enabled, latency hint, URL templates
- [x] URL templates validated: `https://` only, placeholders limited to `{id}` (movie) and `{id}`, `{season}`, `{episode}` (tv)
- [x] Safe substitution (no `str.format`), so templates edited in the DB can't run code
- [x] `streaming/providers.py` — the 7 built-in servers (Videasy, Vidking, VidFast, 111movies, peachify, StreamVault, SCREENSCAPE)
- [x] `streaming_servers` collection, unique `key` index, `(enabled, priority)` index
- [x] Defaults seeded on startup when the collection is empty (never re-adds servers you removed)
- [x] `scripts/sync_streaming_servers.py` — add missing defaults, `--overwrite` to reset to code
- [x] `GET /streaming/servers` — enabled servers in priority order (templates not exposed)
- [x] `GET /streaming/sources/{media_type}/{tmdb_id}?season=&episode=&server=` — resolved embed URLs
- [x] `season` + `episode` required for `tv`, rejected for `movie`
- [x] 60 s in-memory cache of the server list; invalid DB entries skipped with a warning
- [x] Unit tests (models, routes, seeding) + integration tests against Atlas
- [x] Admin endpoints: `GET/POST /admin/streaming/servers`, `PATCH/DELETE /admin/streaming/servers/{key}` 🛡 — templates re-validated, duplicate key 409, cache cleared on every write
- [x] **Frontend:** `/admin` servers table — enable/disable switch and priority per server
- [x] **Frontend:** `Player` reads servers from `/streaming/servers` and URLs from `/streaming/sources` (`useStreamingSources`); `mockData/playesHelper.js` servers no longer used

## Phase 3 — Auth & users

- [x] `users` collection, unique index on `email` and `username` (created at startup since Phase 0)
- [x] Password hashing (argon2id via `pwdlib`), run in a worker thread; old hashes upgraded on login
- [x] `POST /auth/register` — creates the account and signs in (201); duplicate email/username → 409 with the field
- [x] `POST /auth/login` → access token (15 min JWT) in the body + refresh token in an httpOnly cookie
- [x] Login timing is the same for unknown emails and wrong passwords (no account probing)
- [x] `POST /auth/refresh` — refresh token rotation, stored as SHA-256 hashes in `refresh_tokens` (TTL index)
- [x] Reuse detection: replaying a rotated token revokes the whole device session (10 s grace for parallel tabs)
- [x] `POST /auth/logout` — revokes this device's session and clears the cookie (idempotent)
- [x] `get_current_user` dependency (`CurrentUserDep`): checks the JWT, then that the user still exists and is active
- [x] `require_admin` dependency (`AdminOnly`) + `role` field (`user` / `admin`)
- [x] Guest mode: `OptionalUserDep` (user or `None`); a bad token is still 401, never a silent guest
- [x] Access policy test: every route classified as guest or account; watching can never require sign-in
- [x] Streaming personalised for signed-in users (their `default_server` listed first)
- [x] `GET /users/me`, `PATCH /users/me` (display name, https avatar URL)
- [x] `GET/PATCH /users/me/preferences` — language, autoplay next episode, preferred audio, default server
- [x] Rate limits per IP: register 5/h, login 10/min, refresh 30/min → 429 + `Retry-After`
- [x] Settings safety checks: JWT secret ≥ 32 chars, no placeholder in production, SameSite=none needs Secure
- [x] Unit tests (security, rate limiter, auth service) + integration tests for the full HTTP flow
- [x] `POST /auth/password` 🔒 — checks the current password, revokes every refresh token, returns a fresh session for this device (5 per 15 min per user)
- [x] `POST /auth/logout-all` 🔒 — revokes every refresh token and clears the cookie
- [x] Session version (`sv` claim on access tokens, `session_version` on the user): password change and log-out-everywhere also kill access tokens already issued, not just refresh tokens
- [ ] Email verification and password reset — **blocked: needs an email provider** (SMTP / Resend / SES). The account model is ready; add when a provider is chosen.
- [x] Admin endpoints for streaming servers (see Phase 2)
- [x] **Frontend:** guest by default: on load call `/auth/refresh` only if this browser has signed in before; a 401 means guest mode (no redirect)
- [x] **Frontend:** `authSlice`, `/login` + `/register` page, topbar account menu with sign out; access token in memory, auto-refresh on 401
- [x] **Frontend:** `/profile` — avatar, display name + avatar URL editing, username/email, member since, list counts; guests get a sign-in prompt
- [x] **Frontend:** `/settings` — default server, SUB/DUB, autoplay next, language (guests: saved in this browser; accounts: on the server) + change password and log out everywhere
- [x] **Frontend:** on sign-up/login, the guest's local settings are `PATCH`ed to `/users/me/preferences` once, then cleared (`usePreferencesSync`)
- [x] **Frontend:** the player opens on the preferred SUB/DUB tab and lists the default server first (guests too)
- [x] **Frontend:** account block (Sign in / profile / settings / sign out) in the mobile drawer; Settings + Admin links in the topbar menu

## Phase 4 — Continue watching

Guests keep using `localStorage` (`frontend/src/features/shared/hooks/usePlayer.js`, max 50
titles). Signed-in users get the same list synced to their account, and a guest's local
history is merged in when they sign up or log in.

- [x] `watch_history` collection: one entry per (user, title), with a snapshot (title, poster path, year, genres)
- [x] Indexes: unique `(user_id, media_type, tmdb_id)`, `(user_id, last_watched_at desc)`
- [x] `PUT /me/history/{media_type}/{tmdb_id}` 🔒 — record a title or episode (season, episode, server; position/duration optional)
- [x] `GET /me/history?limit=` 🔒 — newest first
- [x] `DELETE /me/history/{media_type}/{tmdb_id}` 🔒 — idempotent (204 even if absent)
- [x] `DELETE /me/history` 🔒 — clear all
- [x] `POST /me/history/import` 🔒 — merge guest history: newer watch wins per title, duplicates collapsed, max 50 items per call
- [x] Import is lenient: invalid items are skipped and reported by index; JS `Date.now()` timestamps accepted; future times clamped
- [x] Capped at 50 titles per user (oldest dropped), matching the frontend
- [x] Posters stored as TMDB file paths (`/abc.jpg`), never arbitrary URLs
- [x] Season/episode rule shared with streaming (`common/types.episode_fields_error`)
- [x] Unit tests (service rules with a fake repo) + integration tests (HTTP flow, user isolation, cap)
- [ ] Playback position — **blocked: the third-party embeds don't report playback time** to the page. Fields are ready (`position_seconds`, `duration_seconds`) for when a server posts progress events.
- [x] **Frontend:** guests keep writing to localStorage; signed-in users `PUT` to the API (same 2-minute trigger)
- [x] **Frontend:** after login/sign-up, `POST /me/history/import` with the local list, then clear it (`useHistorySync`)
- [x] **Frontend:** Home / Sidebar "Continue watching" read from `GET /me/history` when signed in
- [x] **Frontend:** the player resumes a series at the last watched episode and server

## Phase 5 — Library (My List / Favourites)

Account only. Guests see the buttons, and pressing one prompts them to sign in.

- [x] `library_items` collection, `list` field = `watchlist | favourites` (`watchlist` is "My List" in the UI)
- [x] Indexes: unique `(user_id, list, media_type, tmdb_id)`, `(user_id, list, added_at desc)`, `(user_id, media_type, tmdb_id)`
- [x] `GET /me/library/{list}?page=&limit=&media_type=` 🔒 — newest first, paginated
- [x] `PUT /me/library/{list}/{media_type}/{tmdb_id}` 🔒 — add title, idempotent (stores a snapshot: title, poster path, year, genres, rating)
- [x] `DELETE /me/library/{list}/{media_type}/{tmdb_id}` 🔒 — idempotent (204 even if absent)
- [x] `GET /me/library/status/{media_type}/{tmdb_id}` 🔒 — is the title in each list?
- [x] 1000 titles per list; a new title on a full list is `409`
- [x] Unit tests (service rules, schema) + integration tests (HTTP flow, isolation, validation)
- [x] **Frontend:** `/my-list` and `/favourites` pages (filter, load more, remove); "Sign in to save" prompt for guests
- [x] **Frontend:** My List (+/✓) and Favourite (♥) buttons on the title page, optimistic with rollback
- [x] **Frontend:** "+" on poster cards adds to My List; guests are sent to sign in and back
- [x] `POST /me/library/status` 🔒 — status of up to 100 titles in one call, in the order asked
- [x] **Frontend:** poster cards show ✓ for saved titles and toggle My List; card status calls made at the same moment are batched into one request (100 cards → 1 call)

## Phase 6 — Comments & community

Replaces the seed data in `CommentSection.jsx` and `CommunitySection.jsx`.
Everyone can read; only signed-in users can write or like.

- [x] `comments` collection (`media_type`, `tmdb_id`, `season`, `episode`, `parent_id`, `user_id`, `title`, `text`, `spoiler`, `like_count`, `reply_count`)
- [x] `comment_likes` collection, unique index on `(comment_id, user_id)`
- [x] `GET /comments?media_type=&tmdb_id=&sort=newest|top&cursor=` (guests) — adds `liked_by_me` / `is_mine` for signed-in users (`OptionalUserDep`)
- [x] `GET /comments/{id}/replies` (guests) — loaded when a thread is opened
- [x] `GET /comments/recent?sort=` (guests) — community feed across titles (no spoilers)
- [x] `POST /comments` 🔒 — top-level comment or reply (one level deep; replies to replies join the root thread)
- [x] `PATCH /comments/{id}` 🔒 (author only) / `DELETE /comments/{id}` 🔒 (author or admin, soft delete with placeholder)
- [x] `POST /comments/{id}/like` / `DELETE /comments/{id}/like` 🔒 — idempotent
- [x] Optional episode scope (`season`, `episode`)
- [x] Spoiler flag, length/whitespace validation, link limit (spam guard), per-account rate limits
- [x] Profanity filter: listed words masked on save (`f***`), whole words only (no Scunthorpe problem)
- [x] `POST /comments/{id}/report` 🔒 — reason (spam, harassment, hate, spoiler, other) + note; once per user; not on your own; 20/h; `reported_by_me` in listings
- [x] Auto-hide at 5 reports until an admin reviews it
- [x] `GET /admin/comments/reports` 🛡 (most reported first, with reason counts) and `POST /admin/comments/{id}/dismiss` 🛡; admins delete with `DELETE /comments/{id}`
- [x] **Frontend:** "Report" with a reason picker on others' comments; `/admin` moderation queue with Keep / Delete
- [x] Unit + integration tests
- [x] **Frontend:** comment section on the player (post, reply, @mention, edit, delete, like, spoiler cover, Newest/Top, infinite scroll); guests see a "Sign in to comment" box
- [x] **Frontend:** community section on Home and title pages reads the recent feed and links to each title

## Phase 7 — Hardening & deployment

- [ ] `Dockerfile` (multi-stage, non-root user)
- [ ] `docker-compose.yml` (api + mongo for local dev)
- [ ] Global rate limiting (auth endpoints already limited; move counts to Redis for multiple workers)
- [ ] Security headers, strict CORS for production origins
- [ ] Structured JSON logging in production
- [ ] CI: lint + tests on every push (GitHub Actions)
- [ ] Test coverage ≥ 80% on services
- [ ] Redis cache for TMDB responses (replace `common/cache.py` when running multiple workers)
- [ ] Rate limit guest-facing endpoints (TMDB proxy, images, streaming) per client IP
- [ ] CDN in front of `/images` (or switch the frontend back to TMDB's CDN if bandwidth matters)
- [ ] Deployment guide in `backend/README.md`

## Phase 8 — Anime, manga & novels (future)

- [ ] Choose data sources (e.g. AniList / Jikan for anime, MangaDex for manga)
- [ ] `anime` module — catalog + streaming sources
- [ ] `manga` module — catalog, chapters, reader progress
- [ ] `novels` module — catalog, chapters, reader progress
- [ ] Shared "reading progress" model (like continue watching)

---

## Changelog

| Date | Change |
|------|--------|
| 2026-12-18 | Backend structure scaffolded; README and feature checklist created |
| 2026-12-18 | Settings module, connection check script; Atlas DB `zoromv` created; TMDB base URL switched to `api.tmdb.org` |
| 2026-12-18 | Phase 0 complete: app factory, lifespan, error format, logging, CORS, health checks, tests; `backend/` now tracked by git |
| 2026-12-18 | Phase 1 backend: TMDB API + image proxy endpoints with caching, retries, allowlist; 54 tests |
| 2026-12-18 | Docs refresh: README status, structure, testing and troubleshooting sections |
| 2026-12-18 | Phase 2 backend: streaming servers in MongoDB, `/streaming/servers` + `/streaming/sources`, sync script; image proxy retries network errors; 90 tests |
| 2026-12-18 | Phase 3 backend: register/login/refresh/logout with rotating httpOnly refresh cookie, `/users/me` + preferences, rate limits; 130 tests |
| 2026-12-18 | Guest-first access model: `OptionalUserDep`, access policy test, preferred server for signed-in users; Phases 4–6 replanned around guests; 137 tests |
| 2026-12-18 | Phase 4 backend: watch history CRUD, guest history import with newest-wins merge, 50-title cap; 154 tests |
| 2026-12-18 | Frontend integrated: TMDB + images via proxy (key removed from the bundle), streaming from the API, sign in/up/out with silent refresh, synced continue watching with guest import; Vite dev proxy; 25/25 browser e2e checks |
| 2026-12-18 | Phase 5: My List + Favourites API (idempotent add, status, paging, 1000 cap) and frontend pages/buttons; 170 backend tests, 19/19 library + 25/25 regression browser checks |
| 2026-12-18 | Phase 6: comments with one-level threads, cursor paging, likes, soft delete, spoilers, community feed; frontend comment and community sections on the API; 194 backend tests, 22/22 comments + 44/44 regression browser checks |
| 2026-12-18 | Remaining Phase 2–6 items: change password + log out everywhere (session version), admin server CRUD, batch library status, comment reports + profanity mask + moderation queue; frontend Profile, Settings (guest prefs synced on sign-in), Admin page, ✓ on poster cards, mobile sign-in; 213 backend tests, 42/42 account + 66/66 regression browser checks |
