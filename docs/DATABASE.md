# Database and user data

CareerConnect uses SQLite. The Python server opens its configured database from
`CAREERCONNECT_DB`; local development defaults to `careerconnect.db`, while the
Railway deployment mounts the persistent database at `/data/careerconnect.db`.
Every database connection enables SQLite foreign-key enforcement.

## Tables

### Public opportunity catalog

- `companies`: `id` (primary key), `name`, `slug` (unique), `description`,
  `industry`, `website`, `headquarters`, `careers_url`, `logo_url`, `verified`,
  `source_url`, `last_verified_at`.
- `startups`: `id` (primary key), `name`, `slug` (unique), `description`,
  `industry`, `stage`, `location`, `website`, `careers_url`, `hiring`,
  `verified`, `source_url`, `last_verified_at`.
- `opportunities`: `id` (text primary key), `category`, `title`, `company`,
  `company_id`, `location`, `work_mode`, `experience`, `employment_type`,
  `salary_label`, `salary_min`, `description`, `application_url`,
  `posting_date`, `deadline`, `skills` (JSON text), `source_name`, `source_url`,
  `verified`, `status`, `last_verified_at`. The feed syncs use Remotive and The
  Muse's official public API. The Muse records retain `source_name='The Muse'`
  and the landing page in `source_url` for attribution.

### Accounts and authentication

- `users`: `id` (primary key), `email` (unique), `name`, `phone`, `role`,
  `password_hash`, `google_sub` (unique), `terms_accepted_at`, `created_at`,
  `date_of_birth`, `gender`, `location`, `address`, `location_accuracy`,
  `country`, `state`, `city`, `postal_code`, `latitude`, `longitude`.
- `auth_sessions`: `token_hash` (primary key), `user_id` (references `users`),
  `expires_at`, `oauth_state`, `oauth_nonce`, `pending_google_json`.

### Chatbot

- `chat_conversations`: `id` (text primary key), `user_id` (references `users`),
  `title`, `created_at`, `updated_at`, `mode` (`normal` or `interview_prep`).
- `chat_messages`: `id` (primary key), `conversation_id` (references
  `chat_conversations`), `role`, `content`, `created_at`.
- `chat_feedback`: `id` (primary key), nullable `conversation_id` and `user_id`
  references, `rating` (`-1` or `1`), `created_at`. Anonymous feedback stores
  only its rating.
- `chat_search_events`: `id`, normalized `keyword_set`, `category`, and
  `created_at` for zero-result job and internship searches. It contains no user
  identifiers and powers the admin chat statistics summary.

### Per-user career data

- `saved_opportunities`: `id` (primary key), `user_id` (references `users`),
  `opportunity_id` (text), `created_at`; one row per user/opportunity pair.
- `applications`: `id` (primary key), `user_id` (references `users`), nullable
  `opportunity_id`, `title`, `company`, `application_url`, `status` (`saved`,
  `applied`, `interview`, `offer`, `rejected`), `notes`, `applied_at`,
  `updated_at`.
- `user_profile_details`: `user_id` (primary key and reference to `users`),
  `headline`, `education`, `skills` (JSON text), `target_role`,
  `resume_summary`, `updated_at`.
- `user_data_imports`: `user_id` (primary key and reference to `users`),
  `imported_at`; prevents repeated imports from the old browser storage.
- `schema_migrations`: `version` (primary key), `applied_at`.

All user-data foreign keys use `ON DELETE CASCADE`. Migration version 1 adds the
career-data tables and their indexes. Migrations only create new tables or
indexes and record the version after successful creation; they do not drop or
rewrite existing catalog, account, or chat tables.
Migration version 2 adds the conversation `mode` column and the aggregate
`chat_search_events` table without changing existing conversation data.

## Chat and recommendation endpoints

- `POST /api/chat` and `/api/chat/stream` use rule-based category, skill,
  location, work-mode, experience, and salary filters over approved verified
  listings. Listing answers are composed from database rows. Keyword misses
  fall back to recent listings and are recorded as an aggregate search event.
  Responses include up to five safe listing cards.
- `GET /api/chat/suggestions` returns profile-aware starter prompts when a
  session exists and general career prompts to anonymous visitors.
- `GET /api/me/recommendations` requires a signed-in session and returns public
  listings ranked using only that account's profile skills, target role, and
  location, with a 0–100 score and up to three matched skills.
- `GET /api/me/upcoming-deadlines` requires a signed-in session and returns
  opportunities saved or tracked by that account with deadlines in the next
  seven days.
- `GET /api/admin/chat-stats` requires the admin token and includes aggregate
  zero-result search counts and up to ten keyword/category groups. No account
  identifiers or message text are included.

## Relationships

```text
users 1 ─── * auth_sessions
users 1 ─── * chat_conversations 1 ─── * chat_messages
users 1 ─── * saved_opportunities ─── opportunity_id (catalog reference)
users 1 ─── * applications ───────── opportunity_id (catalog reference)
users 1 ─── 1 user_profile_details
users 1 ─── 0..1 user_data_imports
users 1 ─── * chat_feedback
chat_conversations 1 ─── * chat_feedback (optional for anonymous ratings)
```

`opportunity_id` in per-user tables is a text catalog reference without a
foreign key so saved historical items remain addressable if an external listing
disappears.

## Migrations

`init_db()` creates `schema_migrations`, checks applied versions, and applies
missing additive migrations with `CREATE TABLE IF NOT EXISTS` and
`CREATE INDEX IF NOT EXISTS`. The schema migration version is recorded only
after its objects are created. Existing tables and rows are preserved. Normal
server startup applies pending migrations.

## Backups

For a consistent local SQLite copy, run:

```powershell
python scripts/backup_db.py
```

It uses SQLite's online backup API and writes a timestamped database under the
git-ignored `backups/` directory. Set `CAREERCONNECT_DB` first if the source is
not the local default.

For a Railway volume backup, open a service shell with the persistent volume
mounted and run:

```sh
sqlite3 /data/careerconnect.db ".backup '/data/careerconnect-backup-$(date +%Y%m%d-%H%M%S).db'"
```

Copy the resulting file off the volume to durable storage. Do not commit the
backup or the live database to Git.
