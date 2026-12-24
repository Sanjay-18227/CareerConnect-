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

Set `GROQ_API_KEY` as a Railway service variable; it is read only by
`server.py` and must never be added to frontend assets or GitHub Pages
variables. The optional
`GROQ_MODEL` variable defaults to `openai/gpt-oss-20b`, and
`CHAT_RATE_LIMIT_PER_MINUTE` defaults to 20 requests per client. Keep the Groq
model name and key on the Python backend.

GitHub Pages serves only the static chatbot interface. In GitHub repository
**Settings → Secrets and variables → Actions → Variables**, set the public
`CAREERCONNECT_API_BASE` variable to the active Railway service origin, such as
`https://<active-service>.up.railway.app` (not `localhost`). The Pages workflow
injects this value into every generated HTML page; it fails rather than
publishing if the variable is missing or is not HTTPS. Redeploy Pages after
changing the variable. Without this base, browser requests resolve against the
static Pages host, which does not provide `/api/chat` or `/api/chat/stream`.
The frontend retries with `/api/chat` if streaming is unavailable. Signed-in
chat history and feedback are stored in the Railway database; anonymous history
remains in the browser session and anonymous feedback stores only its rating.
Conversations older than 90 days are purged at startup, and the admin-only
`GET /api/admin/chat-stats` endpoint returns aggregate counts and common message
keywords without user identifiers or message contents.

After deployment, verify `https://<active-service>.up.railway.app/api/status`
returns HTTP 200 and JSON before testing chat. A Railway "Application not
found" 404 means the configured public service/domain is not serving this
backend; frontend configuration alone cannot make chat available. Ensure
`CAREERCONNECT_ALLOWED_ORIGINS` contains the exact Pages origin
(`https://sanjay-18227.github.io`) so credentialed API and streaming requests
pass CORS checks.

Signed-in dashboard data is served by `/api/me/saved`, `/api/me/applications`,
`/api/me/profile-details`, `/api/me/summary`, `/api/me/recommendations`, and
`/api/me/upcoming-deadlines`. Recommendations and reminders require the
signed-in user's session and use only that user's profile or saved/tracked
items. User rows are tied to the
authenticated session and cascade when an account is removed. Legacy browser
saved items and applications are imported once on the signed-in dashboard.

The chat supports rule-based filters for listing category, work mode, location,
skills, experience, and salary. Interview prep mode is stored on each signed-in
conversation. The admin-only `GET /api/admin/chat-stats` also includes aggregate
zero-result category and keyword groups; these aggregates contain no account
identifiers or message contents.

The server refreshes internships from The Muse's official public jobs API along
with Remotive. The Muse listings retain their source name and landing-page URL;
keep this attribution visible when publishing or exporting those opportunities.
The periodic refresh and the admin refresh action update both sources.

### Manually importing internships

Use `docs/internships_template.csv` as a header/example file. Replace every
`EXAMPLE` value with a current opportunity and its public source before import.
From `admin.html`, enter the configured admin token, choose the CSV, and select
**Import CSV**. Imported rows are pending. Review the source URL and listing
details in the opportunity queue, then choose **Approve** to make a row public
or **Reject** to keep it hidden. Approval sets the record verified and approved.

Chat also exposes `GET /api/chat/suggestions`. Its starter prompts use the
signed-in user's target role and skills when available; anonymous users receive
general career categories.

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
active public HTTPS Railway URL, for example:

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
