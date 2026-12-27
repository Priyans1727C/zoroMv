<div align="center">

<img src="frontend/public/icon-192.png" alt="ZoroMv logo" width="96">

# ZoroMv

**Watch, save and talk about movies and series. No account needed to press play.**

[Features](#features) · [Quick start](#quick-start) · [Configuration](#configuration) · [Deployment](#deployment) · [Troubleshooting](#troubleshooting)

![React 19](https://img.shields.io/badge/React-19-087ea4?logo=react&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.12+-009688?logo=fastapi&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-7+-47a248?logo=mongodb&logoColor=white)

</div>

ZoroMv is a web app for finding and streaming movies and TV series on phones and computers. Titles,
artwork and cast come from [TMDB](https://www.themoviedb.org/). Videos play through third-party embed
servers, and viewers can switch server if one doesn't work.

| Document | What's in it |
|---|---|
| **README.md** (this file) | What the app does, how to run it and how to put it online |
| [FEATURES.md](FEATURES.md) | What is finished, what is left, and the changelog |
| [backend/README.md](backend/README.md) | API reference, database, backend structure and conventions |

<details>
<summary><b>Table of contents</b></summary>

- [Features](#features)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Project structure](#project-structure)
- [Development](#development)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Roadmap](#roadmap)
- [Disclaimer](#disclaimer)

</details>

---

## Features

### Guests and accounts

Anyone can watch. An account only stores things that belong to *you*. When a guest signs in, the
history and settings saved in their browser move into the account.

| | Guest | Signed in |
|---|:---:|:---:|
| Browse, search and watch | ✅ | ✅ |
| Read comments | ✅ | ✅ |
| Continue watching | This browser | Every device |
| Player settings | This browser | Every device |
| Notifications | Announcements | Announcements, messages and replies |
| My List and Favourites | ❌ | ✅ |
| Write, like and report comments | ❌ | ✅ |

### For viewers

- **Discover:** a Home page with trending, popular and top-rated titles; Explore and Search with filters
  for genre, year, rating and language.
- **Title pages:** cast, trailer, seasons, episodes and similar titles.
- **Player:** several servers to choose from, SUB/DUB choice, and series reopen at the last episode watched.
- **Community:** comments with replies, likes and spoiler covers, plus a feed of recent comments.
- **Account:** email and password or Google sign-in, profile, password change, and "log out everywhere".

### For admins

The `/admin` page has five tabs:

| Tab | What you can do |
|---|---|
| **Overview** | See user and comment counts and the most watched titles |
| **Users** | Search accounts, change roles, block or unblock, message one person |
| **Comments** | Read all comments and review reported ones |
| **Notifications** | Send an announcement to everyone or a message to one user, then edit or remove it |
| **Servers** | Add, edit, reorder or turn off streaming servers |

---

## How it works

```mermaid
flowchart LR
    Browser["Browser<br/>React app"]
    API["Backend<br/>FastAPI"]
    DB[("MongoDB")]
    TMDB["TMDB<br/>titles and artwork"]
    Firebase["Firebase<br/>sign-in and emails"]
    Embed["Embed servers<br/>video"]

    Browser -->|"API requests"| API
    Browser -->|"sign in"| Firebase
    Browser -->|"play"| Embed
    API --> DB
    API -->|"cached"| TMDB
    API -->|"check sign-in"| Firebase
```

- **The TMDB key stays on the server.** The browser asks the backend, which adds the key and caches the answers.
- **Firebase holds the passwords.** The backend only checks the sign-in token and stores the user's own data.
- **Video never passes through the backend.** It gives the player an embed address, and the browser loads it.

| Layer | Tools |
|---|---|
| Frontend | React 19, Vite 8, React Router 8, TanStack Query, Redux Toolkit, Tailwind CSS 4, Framer Motion |
| Backend | Python 3.12+, FastAPI, Pydantic 2, PyMongo (async), httpx |
| Database | MongoDB |
| Services | Firebase Authentication, TMDB API |
| Quality | pytest, ruff, ESLint |

---

## Quick start

### 1. Get what you need

| Need | Where |
|---|---|
| Node.js 22.22+ or 24+ | [nodejs.org](https://nodejs.org/) |
| Python 3.12+ | [python.org](https://www.python.org/downloads/) |
| MongoDB 7+ | [Atlas](https://www.mongodb.com/atlas), a local install or Docker |
| TMDB API key | [TMDB account settings](https://www.themoviedb.org/settings/api) |
| Firebase project | [Firebase console](https://console.firebase.google.com/) |

### 2. Set up Firebase

1. Create a project. Under **Authentication → Sign-in method**, turn on **Email/Password** and **Google**.
2. Under **Project settings → General → Your apps**, add a web app. Its values go in `frontend/.env`.
3. Under **Project settings → Service accounts**, choose **Generate new private key**. You'll save this file
   as `backend/secrets/zoromv-firebase.json`.

> [!WARNING]
> The service account key gives full access to your Firebase project. `secrets/` and `.env` files are
> git-ignored. Never commit or share them.

### 3. Get the code

```bash
git clone https://github.com/Priyans1727C/zoroMv.git
cd zoroMv
```

### 4. Start the backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env             # then set MONGODB_URI and TMDB_API_KEY
mkdir -p secrets                 # then save the Firebase key here as zoromv-firebase.json

python -m scripts.check_connections   # checks MongoDB and TMDB
uvicorn app.main:app --reload
```

The API runs at <http://localhost:8000>, with interactive docs at <http://localhost:8000/docs>.

### 5. Start the frontend

In a second terminal, from the project folder:

```bash
cd frontend
npm ci
cp .env.example .env             # then set the VITE_FIREBASE_* values
npm run dev
```

Open <http://localhost:5173>. A first visit starts on the sign-in page; choose **Continue as guest** to skip it.

### 6. Make yourself an admin

Sign in once so your account exists. Then change its role in Atlas or `mongosh`, in the `zoromv` database:

```js
db.users.updateOne({ email: "you@example.com" }, { $set: { role: "admin" } })
```

Reload the site and the Admin page appears in the menu. From there you can make other people admins.

---

## Configuration

Each part reads its own `.env` file. The `.env.example` files list every setting with a comment.

### Backend (`backend/.env`)

| Variable | Required | What it is |
|---|:---:|---|
| `MONGODB_URI` | ✅ | MongoDB connection string |
| `TMDB_API_KEY` | ✅ | Your TMDB key |
| `FIREBASE_CREDENTIALS_FILE` | | Path to the service account key. Default: `secrets/zoromv-firebase.json` |
| `MONGODB_DB_NAME` | | Database name. Default: `zoromv` |
| `APP_ENV` | | `development`, `staging` or `production` |
| `DEBUG` | | `false` on the live server |
| `CORS_ORIGINS` | | Sites allowed to call the API, as a JSON list: `["https://zoromv.example"]` |

### Frontend (`frontend/.env`)

| Variable | Required | What it is |
|---|:---:|---|
| `VITE_FIREBASE_*` (7 values) | ✅ | The Firebase web app's settings. The build stops if one is missing |
| `VITE_API_BASE_URL` | Live site | The backend's address. Keep `/api/v1` for local development |
| `BACKEND_URL` | | Where the dev server forwards `/api`. Default: `http://127.0.0.1:8000` |

Everything that starts with `VITE_` ends up in the public website, so never put a secret there. The Firebase
web values are meant to be public.

---

## Project structure

```text
zoroMv/
├── frontend/                 React app
│   ├── public/               Icons, robots.txt, hosting rules
│   ├── src/
│   │   ├── api/              HTTP clients and image addresses
│   │   ├── features/         One folder per feature (home, auth, library, comments, admin, ...)
│   │   ├── layouts/          Header, sidebar, phone menu, footer
│   │   ├── lib/              Firebase and Analytics setup
│   │   └── routes/           Pages and their addresses
│   └── vite.config.js        Dev proxy, build and Content-Security-Policy
├── backend/                  FastAPI service
│   ├── app/
│   │   ├── core/             Settings, errors, logging, security
│   │   ├── integrations/     TMDB, Firebase, profile picture check
│   │   └── modules/          One folder per feature
│   ├── scripts/              Connection check, streaming server sync
│   └── tests/                Unit and integration tests
├── FEATURES.md
└── README.md
```

<details>
<summary><b>Where to find things in the frontend</b></summary>

| Path in `frontend/src/` | Purpose |
|---|---|
| `api/client.js` | Backend client: adds the sign-in token and renews it once after a 401 |
| `api/axios.js`, `api/images.js` | TMDB data and images, both through the backend |
| `routes/pages.js` | Pages that are downloaded only when needed |
| `features/auth/` | Sign-in pages, Firebase, and the first-visit check |
| `features/account/` | Profile, Settings and synced preferences |
| `features/discover/` | Explore, and the filters shared with Search |
| `features/shared/hooks/` | Continue watching, history sync, streaming servers |
| `features/shared/components/page/` | The page header and poster grid most pages share |

</details>

The backend's structure and conventions are in [backend/README.md](backend/README.md#project-structure).

---

## Development

### Commands

| Where | Command | What it does |
|---|---|---|
| `frontend/` | `npm run dev` | Start the site and reload on changes |
| `frontend/` | `npm run build` | Build the live version into `dist/` |
| `frontend/` | `npm run preview` | Serve that build locally |
| `frontend/` | `npm run lint` | Check the code with ESLint |
| `backend/` | `uvicorn app.main:app --reload` | Start the API and reload on changes |
| `backend/` | `pytest -m "not integration"` | Unit tests: no network or database |
| `backend/` | `pytest` | All tests. Needs MongoDB and TMDB, and uses a separate test database |
| `backend/` | `ruff check . && ruff format .` | Lint and format |
| `backend/` | `python -m scripts.sync_streaming_servers` | Add missing built-in streaming servers |

### Branches

| Branch | Purpose |
|---|---|
| `dev` | New work goes here first |
| `main` | Finished work |
| `prod` | What the live site should run |

### Good to know

- **New API route?** List it in `backend/tests/unit/test_access_policy.py`, or the tests fail. That check
  makes sure watching never starts to need an account.
- **New outside script or API in the frontend?** Add its address to the Content-Security-Policy in
  `frontend/vite.config.js`, or browsers will block it on the live site.
- **Measuring speed?** Test `npm run build` with `npm run preview`. The dev server is much slower by design.

---

## Deployment

### 1. Backend on Render

Create a **Web Service** with the root directory `backend/`:

| Setting | Value |
|---|---|
| Build command | `pip install .` |
| Start command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Health check path | `/api/v1/health` |

Add the Firebase key as a **Secret File** named `zoromv-firebase.json`, then set:

| Variable | Value |
|---|---|
| `APP_ENV` | `production` |
| `DEBUG` | `false` |
| `CORS_ORIGINS` | Your site only, such as `["https://zoromv.example"]` |
| `MONGODB_URI`, `MONGODB_DB_NAME`, `TMDB_API_KEY` | Same as in your local `.env` |
| `FIREBASE_CREDENTIALS_FILE` | `/etc/secrets/zoromv-firebase.json` |

> [!IMPORTANT]
> Run one worker. Caches and rate limits are kept in memory, so more workers would each have their own.

### 2. Frontend on any static host

| Setting | Value |
|---|---|
| Root directory | `frontend/` |
| Build command | `npm ci && npm run build` |
| Publish directory | `dist` |
| `VITE_API_BASE_URL` | `https://<your-backend>/api/v1` |
| `VITE_FIREBASE_*` | All seven values |

Unknown addresses must open `index.html`, so links and reloads work:

| Host | What to do |
|---|---|
| Vercel | Nothing, `vercel.json` covers it |
| Netlify, Cloudflare Pages | Nothing, `public/_redirects` covers it |
| Render static site | Add a rewrite from `/*` to `/index.html` |

### 3. Firebase

- Add your site's domain under **Authentication → Settings → Authorized domains**.
- To open confirmation and password reset links on your own site, set the action URL under
  **Authentication → Templates** to `https://<your-site>/auth/action`.

### 4. Check the live site

- [ ] `https://<your-backend>/api/v1/health/ready` answers without an error
- [ ] `https://<your-backend>/docs` is **not** available
- [ ] Posters load, and a title plays as a guest
- [ ] Email and Google sign-in both work
- [ ] Reloading a page such as `/explore` doesn't show a 404

---

## Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| "Couldn't load titles" on Home | The backend isn't running or can't reach TMDB. Run `python -m scripts.check_connections` in `backend/` |
| The backend stops at startup | The Firebase key is missing from `backend/secrets/`, or `.env` lacks a required value. The last lines of the output say which |
| MongoDB times out | In Atlas, allow your IP address under **Network Access** |
| `npm run build` stops and lists variables | Set the listed `VITE_FIREBASE_*` values in `frontend/.env` or on the host |
| Google sign-in says the domain isn't allowed | Add the domain to Firebase's **Authorized domains** |
| The live site loads, but every request fails | `CORS_ORIGINS` must contain the exact site address, with `https://` and no trailing slash |
| A reload shows the host's 404 page | The rewrite to `index.html` is missing. See [Frontend on any static host](#2-frontend-on-any-static-host) |
| A video doesn't play | Choose another server in the player. Admins can turn off a broken one |

More backend problems are covered in [backend/README.md](backend/README.md#troubleshooting).

---

## Roadmap

- Anime with its own catalogue and sources
- Manga and novel reader
- Docker setup, and automatic tests on every push

Resuming at the exact minute isn't possible yet, because the embed servers don't report playback time.
The full list is in [FEATURES.md](FEATURES.md).

---

## Disclaimer

- ZoroMv does not host any video files. Playback uses embeds from third-party providers.
- This product uses the TMDB API but is not endorsed or certified by TMDB.
- This project is for learning only.

Created by [Priyanshu Singh](https://github.com/Priyans1727C).
