# Duka-Fy

Single-store inventory, POS and finance system — one store with many users and cashiers, complete finance (invoices, payments, debts, expenses, reports), a warehouse with bins and docks, and customer deliveries. Laravel 12 (PHP 8.4) + Inertia 2 / React 19, PostgreSQL.

## Requirements

- PHP 8.4 with `pdo_pgsql`, `pgsql`, `mbstring`, `gd`, `zip`
- Composer 2, Node 22+, npm
- PostgreSQL 16 or newer (18 recommended), Docker with Colima on macOS

## Local setup (no Docker)

```sh
composer install
npm install
cp .env.example .env
php artisan key:generate
php artisan migrate --seed
npm run build          # or: npm run dev
php artisan serve
```

Seeded logins and demo data come from `database/seeders`. Change the seeded
password immediately on any machine that is reachable from a network.

## Docker stack

```sh
docker compose up --build -d
```

| Service | Port | Purpose |
| --- | --- | --- |
| `app` | 8080 | Apache + PHP, the only service that runs migrations |
| `db` | 5434 | PostgreSQL 18 (volume `pgdata`) |
| `mail` | 8025 | Mailpit inbox for every outgoing email |
| `queue` | — | `queue:work` for emails and background jobs |
| `scheduler` | — | `schedule:work` for discount expiry and stock snapshots |

`queue` and `scheduler` reuse the `app` image, wait for `app` to start, and set
`SKIP_MIGRATE=true` / `SKIP_CACHE=true` so they never race the schema or serve
stale cached config. Keep `scheduler` at exactly one replica; `schedule:work`
is not distributed.

Useful commands:

```sh
docker compose logs -f app
docker compose exec app php artisan migrate:status
docker compose exec app php artisan optimize:clear   # after copying new code
docker compose cp app/. app:/var/www/html/app/       # sync backend changes
docker compose cp public/build/. app:/var/www/html/public/build/
```

After changing PHP or frontend code, run `npm run build`, copy `public/build`
into the container and run `optimize:clear`, otherwise Apache keeps serving the
previous compiled assets.

`docker-compose.yml` reads `.env.docker` as the environment for every service;
`docker-compose.dev.yml` instead bind-mounts the file into the container as
`.env`. Never commit real production credentials.

### Dev overlay vs production image

| Mode | Command | Behaviour |
| --- | --- | --- |
| Production-like | `docker compose up -d --build` | Baked image, cached config/views, fast |
| Dev overlay | `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d` | Bind-mounts the repo, clears caches on boot, live entrypoint |

The dev overlay serves PHP straight from your working folder, so a saved file is
live on the next request; run `npm run dev` on the host for Vite HMR. Queue and
scheduler containers get the same mounts, so queued jobs also run your latest
code. Both modes share the same database and uploads. Switch back to
`docker compose up -d --build` before handing the stack to anyone else.

## Backups

```sh
tools/backup-db.sh                 # -> storage/backups/app-YYYYmmdd-HHMMSS.dump
```

Dumps are custom-format archives. Copy them off the machine and test a restore
periodically; an untested backup is not a backup.

Restore (replaces the whole database, single transaction):

```sh
docker compose stop app queue scheduler
RESTORE_YES=1 tools/restore-db.sh storage/backups/app-20261210-091500.dump
docker compose up -d
```

The restore script refuses to run without `RESTORE_YES=1` and refuses while the
web, queue or scheduler containers are running.

## Tests and quality gates

Tests run against a dedicated PostgreSQL database `inventory_db_testing`
(see `phpunit.xml`); they use `RefreshDatabase`, so the dev data is untouched.

```sh
vendor/bin/phpunit                  # full suite
vendor/bin/phpunit tests/Feature/Qa # behavioural QA suite
vendor/bin/pint --test              # PHP style
npm run format:check                # Prettier
npm run types                       # tsc --noEmit
npm run lint:check                  # ESLint
```

CI (`.github/workflows/`) runs the same checks and must pass before merge. The
linter workflow no longer auto-commits fixes; run `vendor/bin/pint` and
`npm run format` locally.

## Deploying

The image is host-agnostic: any platform that runs a Docker container and gives
it a public HTTPS origin works. The entrypoint validates `APP_KEY` in
production, applies pending migrations (unless `SKIP_MIGRATE=true`), links
storage, warms caches, then hands over to Apache.

### Environment variables

| Variable | Value |
| --- | --- |
| `APP_ENV` / `APP_DEBUG` | `production` / `false` |
| `APP_KEY` | `php artisan key:generate --show` |
| `APP_URL` | Public HTTPS origin, no trailing slash |
| `DB_URL` | Full connection string from the provider (`postgres://…?sslmode=require`) |
| `DB_*` | Only when there is no `DB_URL`; defaults are intentionally blank |
| `TRUSTED_PROXIES` | `*` behind a PaaS load balancer (Render, Koyeb, Fly, Railway); leave unset on a naked VPS |
| `SESSION_DRIVER` / `CACHE_STORE` | `database` (survives container restarts) |
| `SESSION_SECURE_COOKIE` | `true` on HTTPS |
| `QUEUE_CONNECTION` | `database` |
| `RUN_WORKERS` | `true` when the host cannot run separate queue/scheduler services |
| `LOG_CHANNEL` | `stderr` so platform log capture sees errors |
| `RUN_SEEDERS` | Leave unset; seeding on boot duplicates data |
| `PUBLIC_DISK_DRIVER` | `local` (default) or `s3` for object storage |
| `AWS_*` | Key, secret, region, bucket, endpoint, url when `PUBLIC_DISK_DRIVER=s3` |

`RUN_WORKERS=true` starts `queue:work` and `schedule:work` beside Apache, each
restarting itself if it exits. When the platform supports dedicated processes
(docker-compose, Railway, Fly), run them as separate services instead and leave
`RUN_WORKERS` unset. Keep the scheduler at exactly one replica either way.

### Hosted uploads

The `public` disk is local by default (`storage/app/public`). On a PaaS the
container filesystem is ephemeral, so either attach a persistent volume at
`storage/app/public` or point the disk at S3-compatible storage (Cloudflare R2,
Supabase Storage, MinIO) with `PUBLIC_DISK_DRIVER=s3` plus the `AWS_*` values;
the bucket must allow public reads. The backend returns absolute image URLs in
both cases, so the frontend needs no per-host change.

### Host matrix

| Host | Notes |
| --- | --- |
| Render | `render.yaml` blueprint included; it creates the `dukafy-single` web service and its own `dukafy-single-db` database — never reuse the multi-store database. Free Postgres is deleted after 30 days — use Neon with `DB_URL` for a longer test. Free web services sleep after 15 min idle and have no worker services, so keep `RUN_WORKERS=true` and ping `/up` from an external uptime monitor every 10 min. The blueprint seeds demo data on the first boot (`RUN_SEEDERS=true`) — remove that variable once the first deploy is healthy. Resend must use port `2465`; free Render services block 25/465/587. |
| Koyeb / Railway | Single Docker service works; set `TRUSTED_PROXIES=*`, attach a volume or use S3, add Neon for the database. Railway can also run the queue/scheduler as extra processes. |
| Fly.io | Deploy the Dockerfile, mount a volume at `storage/app/public`, set `TRUSTED_PROXIES=*`; machines scale to zero unless kept warm. |
| VPS (Apache/nginx + TLS) | Run `docker compose up -d --build`, keep `TRUSTED_PROXIES` unset, terminate TLS in front. The full compose stack already runs workers separately. |

### Payments and email

M-Pesa (Daraja) and Pesapal call back to the app, so the deployment must be
public HTTPS with `APP_URL` set to that origin, and the callback URLs must be
registered in the Daraja and Pesapal dashboards. Sandbox credentials are fine
for a short live test. The cash-drawer bridge is LAN-only and does not work
through a hosted deployment.

Email uses Resend over SMTP (see `render.yaml`). Without a verified domain,
Resend only delivers to the account owner's address; add a throwaway testing
domain or send test mail to that address.

### Backups against a hosted database

```sh
DATABASE_URL='postgres://…' tools/backup-db.sh
RESTORE_YES=1 DATABASE_URL='postgres://…' tools/restore-db.sh storage/backups/app-….dump
```

Restore replaces every table in one transaction. Put the hosted app into
maintenance mode (`php artisan down`) or scale it to zero first.

Point a `GET /up` health check at the service. Server-side pagination is capped
at 200 rows per request; `perPage=-1` is reserved for report exports.
