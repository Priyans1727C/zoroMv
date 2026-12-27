# ZoroMv: features and progress

What is finished, what is left, and what changed. To run the app, see the [README](README.md).

**Last updated:** 2026-12-27

**Jump to:** [Progress](#progress) · [What's left](#whats-left) · [Guests and accounts](#guests-and-accounts) · [Done](#done) · [In progress](#in-progress) · [Planned](#planned) · [Changelog](#changelog)

| Symbol | Meaning |
|:---:|---|
| ✅ / `[x]` | Done |
| `[ ]` | Not started |
| 🔒 | Needs an account |
| 🛡 | Admins only |

---

## Progress

| Phase | Area | Includes | Status | Items |
|:---:|---|---|---|:---:|
| [0](#phase-0-project-foundation) | Project foundation | App factory, settings, logging, errors, tests | ✅ Done | 16/16 |
| [1](#phase-1-catalog-tmdb-proxy) | TMDB proxy | Titles and images through the backend, cached | ✅ Done | 13/14 |
| [2](#phase-2-streaming-servers) | Streaming servers | Stored in the database, editable by admins | ✅ Done | 15/15 |
| [3](#phase-3-auth--users) | Accounts | Firebase sign-in, profile, settings | ✅ Done | 25/25 |
| [4](#phase-4-continue-watching) | Continue watching | Synced for accounts, in the browser for guests | ✅ Done | 16/17 |
| [5](#phase-5-library-my-list--favourites) | Library | My List and Favourites | ✅ Done | 13/13 |
| [6](#phase-6-comments--community) | Comments | Replies, likes, spoilers, reports | ✅ Done | 18/18 |
| [9](#phase-9-discovery-notifications-and-admin) | Discovery, notifications, admin | Explore, filters, the bell, the admin page | ✅ Done | 12/12 |
| [7](#phase-7-hardening-and-deployment) | Hardening and deployment | Security, speed, hosting | 🟡 In progress | 8/15 |
| [8](#phase-8-anime-manga-and-novels) | Anime, manga, novels | New kinds of content | ⚪ Planned | 0/5 |

Phase numbers are fixed names, not an order: code comments refer to them.

---

## What's left

**Outside this repo**

- **Old Cloudflare worker:** the app no longer uses it. Delete it in the Cloudflare dashboard and replace the TMDB key it holds.
- **Resume at the exact minute:** the embed servers don't report playback time. The database fields are ready for when one does.

**Next**

- Docker setup and automatic tests on every push ([phase 7](#phase-7-hardening-and-deployment))
- Anime, manga and novels ([phase 8](#phase-8-anime-manga-and-novels))

---

## Guests and accounts

Anyone can browse, search and **watch** movies and series without an account.
An account exists only to **store the user's own data**.

| Feature | Guest | Signed in |
|---------|:-----:|:---------:|
| Browse, search, details, trailers (TMDB proxy) | ✅ | ✅ |
| Watch: server list and embed URLs | ✅ | ✅ (preferred server first) |
| Continue watching | ✅ this browser only (localStorage) | ✅ synced to the account |
| Player/UI preferences | ✅ this browser only (localStorage) | ✅ saved to the account |
| Read comments | ✅ | ✅ (+ which ones I liked) |
| Post, edit, like, report comments | ❌ prompt to sign in | ✅ |
| Favourites and My List | ❌ prompt to sign in | ✅ |
| Notifications | ✅ announcements | ✅ + messages and replies |

Rules every phase follows:
- A new endpoint is either a **guest route** (`OptionalUserDep` or no user at all) or an
  **account route** (`CurrentUserDep`). `tests/unit/test_access_policy.py` lists each route
  and fails if one is unclassified, or if a guest route starts requiring an account.
- Guest data lives in the browser. On sign-up or login the frontend **imports** it into
  the account, then clears the local copy.

---

## Done

### Phase 0: Project foundation

<details>
<summary><b>16 of 16 done</b> (click to open)</summary>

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

</details>

### Phase 1: Catalog (TMDB proxy)

<details>
<summary><b>13 of 14 done</b> (click to open)</summary>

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

</details>

### Phase 2: Streaming servers

<details>
<summary><b>15 of 15 done</b> (click to open)</summary>

Servers live in MongoDB, so they can be added, disabled or reordered without a code change.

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
- [x] **Frontend:** `/admin` Servers tab — add, edit, delete, enable/disable and reorder
- [x] **Frontend:** `Player` reads servers from `/streaming/servers` and URLs from `/streaming/sources` (`useStreamingSources`)

</details>

### Phase 3: Auth & users

<details>
<summary><b>25 of 25 done</b> (click to open)</summary>

- [x] Firebase Authentication: email + password, Google, confirmation and reset emails (replaced the backend's own passwords and tokens on 2026-12-26)
- [x] `users` collection, unique index on `firebase_uid`, `email` and `username` (created at startup)
- [x] `POST /auth/session` — checks the Firebase ID token and creates the account on first use; the user chooses a username afterwards (or skips it)
- [x] Unconfirmed email addresses get `403 email_not_verified`
- [x] `get_current_user` dependency (`CurrentUserDep`): checks the ID token, then that the user still exists and is active
- [x] `require_admin` dependency (`AdminOnly`) + `role` field (`user` / `admin`)
- [x] Guest mode: `OptionalUserDep` (user or `None`); a bad token is still 401, never a silent guest
- [x] Access policy test: every route classified as guest or account; watching can never require sign-in
- [x] Streaming personalised for signed-in users (their `default_server` listed first)
- [x] `GET /users/me`, `PATCH /users/me` (username, display name, avatar link)
- [x] Avatar links must be real images: the link is opened safely and checked, and private addresses are refused
- [x] `GET/PATCH /users/me/preferences` — language, autoplay next episode, preferred audio, default server
- [x] Rate limit per IP: session 30/min → 429 + `Retry-After` (Firebase limits password guesses)
- [x] Startup fails if the Firebase service account key is missing
- [x] Unit tests (rate limiter, auth service) + integration tests for the full HTTP flow
- [x] `POST /auth/logout-all` 🔒 — revokes the Firebase sessions; `sessions_valid_from` also ends ID tokens already issued
- [x] Email verification and password reset (Firebase)
- [x] Admin endpoints for streaming servers (see Phase 2)
- [x] **Frontend:** guest by default; Firebase loads on the sign-in page, or if this browser has signed in before
- [x] **Frontend:** `/login`, `/register` (email + password, Google), `/verify-email`, `/welcome` (username and picture, can be skipped), `/forgot-password`, `/reset-password`; ID token renewed on 401
- [x] **Frontend:** `/profile` — avatar, display name + avatar URL editing, username/email, member since, list counts; guests get a sign-in prompt
- [x] **Frontend:** `/settings` — default server, SUB/DUB, autoplay next, language (guests: saved in this browser; accounts: on the server) + change password and log out everywhere
- [x] **Frontend:** on sign-up/login, the guest's local settings are `PATCH`ed to `/users/me/preferences` once, then cleared (`usePreferencesSync`)
- [x] **Frontend:** the player opens on the preferred SUB/DUB tab and lists the default server first (guests too)
- [x] **Frontend:** account block (Sign in / profile / settings / sign out) in the mobile drawer; Settings + Admin links in the topbar menu

</details>

### Phase 4: Continue watching

<details>
<summary><b>16 of 17 done</b> (click to open)</summary>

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

</details>

### Phase 5: Library (My List / Favourites)

<details>
<summary><b>13 of 13 done</b> (click to open)</summary>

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

</details>

### Phase 6: Comments & community

<details>
<summary><b>18 of 18 done</b> (click to open)</summary>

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
- [x] **Frontend:** "Report" with a reason picker on others' comments; `/admin` Comments tab with all comments and a reported queue (Keep / Delete)
- [x] Unit + integration tests
- [x] **Frontend:** comment section on the player (post, reply, @mention, edit, delete, like, spoiler cover, Newest/Top, infinite scroll); guests see a "Sign in to comment" box
- [x] **Frontend:** community section on Home and the `/community` page read the recent feed and link to each title

</details>

### Phase 9: Discovery, notifications and admin

<details>
<summary><b>12 of 12 done</b> (click to open)</summary>

**Discovery**

- [x] **Frontend:** `/explore` with filters for type, genre, sort, year, rating and language, kept in the address
- [x] **Frontend:** the same filters on `/search`

**Notifications**

- [x] `notifications` collection: announcements, messages to one user, and replies to comments
- [x] `GET /notifications` (guests get announcements only)
- [x] `PUT /me/notifications/read` 🔒 — read state follows the account; guests' browsers remember it
- [x] Links in announcements can only open pages on this site
- [x] **Frontend:** bell with unread count and `/notifications` page

**Admin page**

- [x] `GET /admin/stats` 🛡 — user, comment and server counts, most watched titles of the last 30 days
- [x] `GET /admin/users`, `PATCH /admin/users/{id}` 🛡 — search, change role, block or unblock; admins can't change themselves, so the last admin can't be lost
- [x] `GET /admin/comments` 🛡 — every comment, newest first
- [x] `GET/POST /admin/notifications`, `PUT/DELETE /admin/notifications/{id}` 🛡 — send to everyone or one user, edit, take back
- [x] **Frontend:** `/admin` with Overview, Users, Comments, Notifications and Servers tabs

</details>

---

## In progress

### Phase 7: Hardening and deployment

<details open>
<summary><b>8 of 15 done</b></summary>

**Done**

- [x] Security headers on live API responses; CORS limited to the origins in `CORS_ORIGINS`
- [x] Request bodies limited to 256 KB
- [x] Rate limits per visitor for the TMDB proxy (300/min), images (1500/min) and sign-in (30/min), working behind Render's proxy
- [x] API docs and debug output are always off on Render, even if `APP_ENV` is forgotten
- [x] **Frontend:** Content-Security-Policy added at build; the build stops if a Firebase value is missing
- [x] **Frontend:** crash screen; one automatic reload when a tab outlives a deploy
- [x] **Frontend:** faster first load: pages and lower Home rows load when needed, smaller images on phones, `robots.txt`
- [x] Deployment guide in the [root README](README.md#deployment)

**Left**

- [ ] `Dockerfile` (multi-stage, non-root user)
- [ ] `docker-compose.yml` (api + mongo for local dev)
- [ ] CI: lint + tests on every push (GitHub Actions)
- [ ] Structured JSON logging in production
- [ ] Test coverage ≥ 80% on services
- [ ] Redis for the TMDB cache and rate limits, needed before running multiple workers
- [ ] CDN in front of `/images` (or switch the frontend back to TMDB's CDN if bandwidth matters)

</details>

---

## Planned

### Phase 8: Anime, manga and novels

<details open>
<summary><b>0 of 5 done</b></summary>

- [ ] Choose data sources (e.g. AniList / Jikan for anime, MangaDex for manga)
- [ ] `anime` module — catalog + streaming sources
- [ ] `manga` module — catalog, chapters, reader progress
- [ ] `novels` module — catalog, chapters, reader progress
- [ ] Shared "reading progress" model (like continue watching)

</details>

---

## Changelog

Newest first.

### 2026-12-27

- Admin page with tabs, notifications and messages, image-only profile pictures, production hardening; 193 unit tests
- Faster first load, accessibility and SEO fixes; unused code and images removed; `main`, `prod` and `dev` brought in line; README and this file rewritten

### 2026-12-26

- Firebase Authentication replaces the backend's own passwords, JWTs and refresh cookie; confirmed email required; sign-up asks for email and password only; `refresh_tokens` dropped; 187 backend tests
- New sign-in pages, first visits start there, guest entry, profile setup after confirmation, consistent design across pages, new logo, compact filters on Explore and Search

### 2026-12-18

- Backend structure scaffolded; README and feature checklist created
- Settings module, connection check script; Atlas DB `zoromv` created; TMDB base URL switched to `api.tmdb.org`
- Phase 0 complete: app factory, lifespan, error format, logging, CORS, health checks, tests; `backend/` now tracked by git
- Phase 1 backend: TMDB API + image proxy endpoints with caching, retries, allowlist; 54 tests
- Docs refresh: README status, structure, testing and troubleshooting sections
- Phase 2 backend: streaming servers in MongoDB, `/streaming/servers` + `/streaming/sources`, sync script; image proxy retries network errors; 90 tests
- Phase 3 backend: register/login/refresh/logout with rotating httpOnly refresh cookie, `/users/me` + preferences, rate limits; 130 tests
- Guest-first access model: `OptionalUserDep`, access policy test, preferred server for signed-in users; Phases 4–6 replanned around guests; 137 tests
- Phase 4 backend: watch history CRUD, guest history import with newest-wins merge, 50-title cap; 154 tests
- Frontend integrated: TMDB + images via proxy (key removed from the bundle), streaming from the API, sign in/up/out with silent refresh, synced continue watching with guest import; Vite dev proxy; 25/25 browser e2e checks
- Phase 5: My List + Favourites API (idempotent add, status, paging, 1000 cap) and frontend pages/buttons; 170 backend tests, 19/19 library + 25/25 regression browser checks
- Phase 6: comments with one-level threads, cursor paging, likes, soft delete, spoilers, community feed; frontend comment and community sections on the API; 194 backend tests, 22/22 comments + 44/44 regression browser checks
- Remaining Phase 2–6 items: change password + log out everywhere (session version), admin server CRUD, batch library status, comment reports + profanity mask + moderation queue; frontend Profile, Settings (guest prefs synced on sign-in), Admin page, ✓ on poster cards, mobile sign-in; 213 backend tests, 42/42 account + 66/66 regression browser checks

---

**Changing something?** Update this file in the same commit as the code.
