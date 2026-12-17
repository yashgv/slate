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

## Production on AWS (CI/CD)

Slate runs on one EC2 instance in the `student` account (eu-north-1): Caddy (HTTPS,
Let's Encrypt) → web → renderer, from `deploy/docker-compose.prod.yml`. Images live in
ECR, secrets in SSM Parameter Store under `/slate/`, backups in S3. There is no SSH:
administration goes through SSM Session Manager.

| Piece | Where |
|---|---|
| Infrastructure | `infra/slate.yml` (CloudFormation stack `slate`) |
| One-time setup | `AWS_PROFILE=student bash infra/bootstrap.sh` |
| Pipeline | `.github/workflows/pipeline.yml` |
| On the instance | `/srv/slate` (`remote-deploy.sh`, compose file, `.env` written from SSM) |

**Flow.** Every push and PR: typecheck, unit tests, build; both images built once; the
renderer's tests and the full lesson pipeline (model stubbed) run against the real
renderer; the production compose stack runs `scripts/smoke.sh`, which fails the build on
any mismatch. A push to `main` then pushes `slate-web:<sha>` and `slate-renderer:<sha>`
to ECR, runs `remote-deploy.sh deploy <sha>` over SSM, and checks the live site
(`/api/health?deep=1` plus `SAFE=1 scripts/smoke.sh`, which creates nothing). If the new
release does not come up healthy, the script restores the previous one itself; if the
live check fails afterwards, the pipeline rolls back.

**Everyday operations**

```
gh workflow run pipeline --ref main                      # rebuild and deploy main
gh workflow run pipeline --ref main -f tag=<older sha>   # deploy (roll back to) an earlier release
aws ssm start-session --target <instance-id>             # shell on the box
sudo /srv/slate/remote-deploy.sh status                  # current / previous release, containers
sudo /srv/slate/remote-deploy.sh rollback                # previous release
sudo /srv/slate/remote-deploy.sh backup                  # backup now (also nightly at 03:15 UTC)
```

**Secrets and settings** are SSM parameters (`aws ssm put-parameter --name /slate/NAME
--type SecureString --overwrite --value ...`); they take effect on the next deploy. Any
`/slate/NAME` becomes the environment variable `NAME` for the containers.

**Domain.** `slate.eivora.app` is an A record at name.com pointing at the Elastic IP;
Caddy obtains its certificate on the first request after DNS resolves. The instance
also answers at `https://<ip-with-dashes>.sslip.io`.

**Cost.** t3.small + 30 GB gp3 + Elastic IP ≈ $20/month from the Free Plan credits
(they expire 2027-05-29). Check with `aws freetier get-account-plan-state --region us-east-1`.

**Monitoring.** CloudWatch recovers the instance on a failed system status check and
reboots it on a failed instance check. For uptime alerts, point a free UptimeRobot
(or Better Stack) monitor at `https://slate.eivora.app/api/health`.

**Optional CDN.** To put Cloudflare's free proxy in front, move the domain's nameservers
to Cloudflare, set SSL to Full (strict), and add Cloudflare's IP ranges as
`trusted_proxies` with `client_ip_headers CF-Connecting-IP` in `deploy/Caddyfile`;
without that, rate limits would see every visitor as Cloudflare.
