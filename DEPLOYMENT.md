# Deployment

## Local commands (Windows)

From the project directory:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe server.py
```

In another terminal, run the tests:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p test_auth.py -v
```

The local app is available at `http://127.0.0.1:8000`.

## Full application on Railway

Railway runs the Python backend and serves the full application. Add a persistent
volume mounted at `/data`. Set Railway's start command to `python server.py`
and its health check path to `/api/status`, then set these variables:

```text
HOST=0.0.0.0
CAREERCONNECT_DB=/data/careerconnect.db
APP_BASE_URL=https://YOUR-RAILWAY-DOMAIN
GOOGLE_REDIRECT_URI=https://YOUR-RAILWAY-DOMAIN/auth/google/callback
SESSION_COOKIE_SECURE=true
CAREERCONNECT_ALLOWED_ORIGINS=https://sanjay-18227.github.io
GOOGLE_CLIENT_ID=your Google OAuth client ID
GOOGLE_CLIENT_SECRET=your Google OAuth client secret
```

### Chatbot

Set `GROQ_API_KEY` as a Railway service variable. The optional
`GROQ_MODEL` variable defaults to `openai/gpt-oss-20b`, and
`CHAT_RATE_LIMIT_PER_MINUTE` defaults to 20 requests per client. Keep the Groq
key on the Python backend; do not add it to frontend files or GitHub Pages
repository variables.

GitHub Pages serves only the static chatbot interface. Set the Pages repository
variable `CAREERCONNECT_API_BASE` to the public Railway URL so the browser sends
chat requests to the backend `/api/chat/stream` endpoint. The frontend falls
back to `/api/chat` when streaming is unavailable. Signed-in chat history and
feedback are stored in the Railway database; anonymous history remains in the
browser session and anonymous feedback stores only its rating. Conversations
older than 90 days are purged at startup, and the admin-only
`GET /api/admin/chat-stats` endpoint returns aggregate counts and common message
keywords without user identifiers or message contents.

Signed-in dashboard data is served by `/api/me/saved`, `/api/me/applications`,
`/api/me/profile-details`, and `/api/me/summary`. User rows are tied to the
authenticated session and cascade when an account is removed. Legacy browser
saved items and applications are imported once on the signed-in dashboard.

Back up the persistent Railway database regularly. From a Railway service shell
with `/data` mounted, create a consistent snapshot with:

```sh
sqlite3 /data/careerconnect.db ".backup '/data/careerconnect-backup-$(date +%Y%m%d-%H%M%S).db'"
```

Copy that snapshot off the volume. For local databases, run
`python scripts/backup_db.py`; it writes a timestamped copy under `backups/`.
See [docs/DATABASE.md](docs/DATABASE.md) for the schema, migration process, and
backup notes.

Railway supplies `PORT`. The included `Procfile` binds the server on all
interfaces; set `HOST=0.0.0.0` as a Railway variable as well. On the first
start with an empty volume, the app copies only the
public `companies`, `startups`, and `opportunities` catalog tables into the
persistent database. It does not copy local users or authentication sessions.

After Railway assigns the public domain, in Google Cloud Console add:

- Authorized JavaScript origin: `https://YOUR-RAILWAY-DOMAIN`
- Authorized redirect URI: `https://YOUR-RAILWAY-DOMAIN/auth/google/callback`

Keep the local `.env` and `careerconnect.db` out of public commits. Users from
the local development database are not migrated to Railway.

## Static GitHub Pages copy

The Pages workflow publishes the HTML, CSS, JavaScript, and assets only. It
does not publish the Python server, `.env`, or SQLite database. GitHub Pages
cannot run this project's API, password/Google authentication, sessions, or
live opportunity data; use the Railway application for those features.

Set the GitHub Actions repository variable `CAREERCONNECT_API_BASE` to the
public HTTPS Railway URL, for example:

```text
https://careerconnect-production.up.railway.app
```

Add the Pages origin to the Railway variable
`CAREERCONNECT_ALLOWED_ORIGINS=https://sanjay-18227.github.io`. Google OAuth
must use the Railway callback URL, while browser pages remain hosted by GitHub
Pages. Without this backend URL, Google sign-in is intentionally unavailable
instead of sending users to a Pages 404.

In the repository settings, enable **Pages** with **GitHub Actions** as the
build and deployment source. The workflow publishes on pushes to `main` or
`master`, and can also be started manually from the Actions tab. The static
artifact is assembled by `python scripts/build_pages.py`.
