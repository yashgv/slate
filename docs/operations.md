# Operating Slate

## Run

```
cp .env.example .env          # OPENROUTER_API_KEY, RENDERER_TOKEN; SITE_URL in production
docker compose up -d --build  # web on :80, renderer on the internal network
```

Node 22.13 or newer is required (the web image uses `node:22-bookworm-slim`)
for the built-in SQLite driver. The database (`DATA_DIR/slate.db`) is created
and migrated on first use.

## Check it

```
curl -s localhost/api/health            # liveness
curl -s 'localhost/api/health?deep=1'   # renderer reachable
B=http://localhost bash scripts/smoke.sh   # accounts, sharing, CSRF, collections, practice (no model calls)
npm test                                 # unit and integration tests
```

## Back up

```
docker compose exec web node scripts/backup.mjs
```

Writes `slate-<time>.db` (a consistent `VACUUM INTO` copy, safe while the app
runs) and `files-<time>.tar.gz` (lessons and traces) to `DATA_DIR/backups`,
keeping the newest seven (`KEEP`). Copy that folder off the machine, for
example on a daily cron: `0 3 * * * cd /srv/slate && docker compose exec -T web node scripts/backup.mjs && aws s3 sync ...`.

## Restore

1. `docker compose stop web`
2. Copy the chosen `slate-<time>.db` to `DATA_DIR/slate.db` (and delete any
   `slate.db-wal` / `slate.db-shm` beside it).
3. Extract the matching `files-<time>.tar.gz` into `DATA_DIR`.
4. `docker compose start web`

## Security settings

| Variable | Effect |
|---|---|
| `SITE_URL` | Absolute URLs for share links and metadata. Set it. |
| `HSTS=off` | Disable Strict-Transport-Security (only if not served over HTTPS). |
| `SLATE_PASSWORD` | Optional site-wide password; shared pages and their media stay public. |
| `RENDERER_TOKEN` | Shared secret between web and renderer. |

Rate limits are in `lib/ratelimit.ts`; the audit log is the `audit_log` table.
