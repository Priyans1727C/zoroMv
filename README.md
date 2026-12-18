# zoroMv

A streaming platform for movies and TV series, with anime, manga and novels planned next.
Title metadata comes from [TMDB](https://www.themoviedb.org/). Playback uses several third-party embed video servers, and the viewer can switch between them.

> Progress is tracked in [FEATURES.md](FEATURES.md).

---

## Guest mode

No sign-up is needed to watch. Guests can browse, search and stream any movie or series, and
their continue-watching list and settings are kept in the browser. An account only adds the
things that need to be stored for *you*: history and settings synced across devices,
Favourites and My List, and posting or liking comments. When a guest signs up, their local
history and settings move into the new account.

---

## Features

**Live today (frontend)**
- Home page with a hero carousel and rails for trending, popular and top-rated titles
- Movie and series detail pages: cast, seasons, episodes and trailers
- Player with embed servers from the API, season/episode switching and resume where you left off
- Search and category browsing
- Continue watching: in the browser for guests, synced to the account when signed in
- Optional sign in / create account (guests can watch everything), also from the mobile menu
- My List / Favourites pages; poster cards show ✓ for saved titles
- Comments with replies, likes, spoilers and reporting; a community feed
- Profile page and Settings (default server, SUB/DUB, autoplay, language; change password, log out everywhere)
- Admin page for admins: reported-comment queue and streaming-server switches

**Backend**
- ✅ Foundation: app factory, MongoDB Atlas, health checks, logging, error format, tests
- ✅ TMDB API + image proxy with caching, so the API key stays on the server
- ✅ Streaming servers stored in MongoDB and served from the API
- ✅ Frontend uses the backend for TMDB, images, streaming, auth and history
- ✅ Guest-first access: watching never needs an account (enforced by a test)
- ✅ User accounts: register/login, rotating refresh cookie, profile and preferences
- ✅ Continue watching synced across devices (guest history imported on sign-in)
- ✅ My List and Favourites (sign-in prompt for guests)
- ✅ Comments with replies, likes, spoilers and a community feed (guests read, accounts write)
- ✅ Moderation: profanity masking, reports with auto-hide, admin review queue
- ✅ Account security: change password and log out everywhere end every other session at once
- ✅ Admin API for streaming servers (add, edit, disable, reorder)

**Needs something outside this repo**
- Email verification / password reset: needs an email provider
- Resume at the exact minute: the embed servers don't report playback time
- Retire the old Cloudflare worker and rotate its TMDB key (your Cloudflare dashboard)

**Planned**
- Anime streaming
- Manga and novel reader

---

## Tech stack

| Layer | Tools |
|-------|-------|
| Frontend | React 19, Vite, React Router, TanStack Query, Redux Toolkit, Tailwind CSS 4, Framer Motion |
| Backend | Python 3.12+, FastAPI, Pydantic v2, PyMongo (async), httpx, pytest, ruff |
| Database | MongoDB (Atlas) |
| External | TMDB API, embed video providers |

---

## Repository layout

```
zoroMv/
├── frontend/        # React + Vite single-page app
├── backend/         # FastAPI service (see backend/README.md)
├── FEATURES.md      # Feature checklist and changelog
└── README.md
```

---

## Getting started

### Prerequisites
- Node.js 20+
- Python 3.12+
- MongoDB 7+ (Atlas, local install or Docker)
- A TMDB API key

### Frontend

```bash
cd frontend
npm install
cp .env.example .env    # VITE_API_BASE_URL=/api/v1, BACKEND_URL=http://127.0.0.1:8000
npm run dev             # http://localhost:5173 (start the backend too)
```

The frontend has no TMDB key. All data goes through the backend: in development Vite
forwards `/api/*` to `BACKEND_URL`, so there is no CORS setup and the refresh cookie is
first-party. For a production build, set `VITE_API_BASE_URL` to the deployed API
(e.g. `https://api.example.com/api/v1`) and add the site's origin to the backend's `CORS_ORIGINS`.
If the frontend and API are on different sites, the refresh cookie needs
`REFRESH_COOKIE_SAMESITE=none` and `REFRESH_COOKIE_SECURE=true`.

```text
src/api/client.js     backend client: in-memory access token, one shared refresh, retry on 401
src/api/axios.js      TMDB proxy client (/api/v1/tmdb)
src/api/images.js     tmdbImage(path, size) -> /api/v1/images/...
features/auth/        authSlice, login/register page, authService (incl. change password, log out everywhere), useAuth, useSignOut
features/account/     Profile + Settings pages, usePreferences (guest localStorage / account API, synced on sign-in)
features/admin/       /admin page: moderation queue, streaming servers
features/library/     My List / Favourites, batched status for poster cards
features/comments/    comment API + hooks (post, edit, like, report)
features/shared/api/  streamingService, historyService
features/shared/hooks usePlayer (continue watching), useHistorySync, useStreaming (default server + SUB/DUB first)
```

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env    # add TMDB_API_KEY, MONGODB_URI, JWT_SECRET_KEY
python -m scripts.check_connections   # verify MongoDB + TMDB
uvicorn app.main:app --reload         # http://localhost:8000/docs
```

To make someone an admin, set `role: "admin"` on their document in the `users` collection; they
get the Admin page after signing in again.

See [backend/README.md](backend/README.md) for architecture, conventions and the API overview.

---

## Disclaimer

zoroMv does not host any video files. Playback uses embeds from third-party providers.
This project is for learning only.
