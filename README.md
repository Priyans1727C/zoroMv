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
- Admin page for admins: site numbers, users (roles, blocking), comments and reports, announcements, streaming servers
- Notifications: announcements from admins for everyone, messages from admins to one user, and replies to your comments

**Backend**
- ✅ Foundation: app factory, MongoDB Atlas, health checks, logging, error format, tests
- ✅ TMDB API + image proxy with caching, so the API key stays on the server
- ✅ Streaming servers stored in MongoDB and served from the API
- ✅ Frontend uses the backend for TMDB, images, streaming, auth and history
- ✅ Guest-first access: watching never needs an account (enforced by a test)
- ✅ User accounts through Firebase: email + password with confirmed address, Google, password reset
- ✅ Continue watching synced across devices (guest history imported on sign-in)
- ✅ My List and Favourites (sign-in prompt for guests)
- ✅ Comments with replies, likes, spoilers and a community feed (guests read, accounts write)
- ✅ Moderation: profanity masking, reports with auto-hide, admin review queue
- ✅ Account security: change password and log out everywhere end every other session at once
- ✅ Admin API for streaming servers (add, edit, disable, reorder)

**Needs something outside this repo**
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
cp .env.example .env    # API address, and the Firebase web app values from the console
npm run dev             # http://localhost:5173 (start the backend too)
```

The frontend has no TMDB key. All data goes through the backend: in development Vite
forwards `/api/*` to `BACKEND_URL`, so there is no CORS setup. For a production build, set `VITE_API_BASE_URL` to the deployed API
(e.g. `https://api.example.com/api/v1`) and add the site's origin to the backend's `CORS_ORIGINS`.

```text
src/api/client.js     backend client: sends the Firebase ID token, renews it once on 401
src/api/axios.js      TMDB proxy client (/api/v1/tmdb)
src/api/images.js     tmdbImage(path, size) -> /api/v1/images/...
features/auth/        sign-in pages, authService + firebaseAuth, authSlice, useAuth, useSignOut
src/lib/firebase.js   Firebase app, configured by VITE_FIREBASE_* in .env (public values; set them on the build host too)
features/account/     Profile + Settings pages, usePreferences (guest localStorage / account API, synced on sign-in)
features/admin/       /admin page: overview, users, comments, notifications, streaming servers
features/notifications/ bell, /notifications page, read state (account, or localStorage for guests)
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
cp .env.example .env    # add TMDB_API_KEY, MONGODB_URI; put the Firebase key in secrets/zoromv-firebase.json
python -m scripts.check_connections   # verify MongoDB + TMDB
uvicorn app.main:app --reload         # http://localhost:8000/docs
```

Admins can make others admins on the Admin page. For the first one, set `role: "admin"` on their
document in the `users` collection; they get the Admin page after reloading.

## Deploying

**Backend (Render web service, root `backend/`)**

| Setting | Value |
|---|---|
| Build | `pip install .` |
| Start | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` (one worker: caches and rate limits are in memory) |
| Health check | `/api/v1/health` |
| `APP_ENV`, `DEBUG` | `production`, `false` |
| `CORS_ORIGINS` | your site only, e.g. `["https://zoromv.example"]` |
| `MONGODB_URI`, `MONGODB_DB_NAME`, `TMDB_API_KEY` | as in `backend/.env` |
| `FIREBASE_CREDENTIALS_FILE` | `/etc/secrets/zoromv-firebase.json`, with the key added as a Secret File |

**Frontend (any static host, root `frontend/`)**: build `npm ci && npm run build`, publish `dist`. Set
`VITE_API_BASE_URL` (`https://<backend>/api/v1`) and every `VITE_FIREBASE_*` on the host. Unknown paths must
serve `index.html`: done for Vercel (`vercel.json`), Netlify and Cloudflare Pages (`public/_redirects`); on a
Render static site add the rewrite `/*` → `/index.html`. The build adds a Content-Security-Policy
(`vite.config.js`): a new outside script or API must be added there.

**Firebase console**: add the site's domain under Authentication → Settings → Authorized domains.

See [backend/README.md](backend/README.md) for architecture, conventions and the API overview.

---

## Disclaimer

zoroMv does not host any video files. Playback uses embeds from third-party providers.
This project is for learning only.
