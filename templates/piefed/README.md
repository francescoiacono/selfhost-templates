# PieFed with Docker Compose

**Local tested · PieFed v1.9.8** — a single-host deployment for a federated discussion site.
See [validation](#validation) for the tested configuration and limits. No provider adapter is included.

## Source and requirements

- [PieFed by Rimu and contributors](https://codeberg.org/rimu/pyfedi), [stable release v1.9.8](https://codeberg.org/rimu/pyfedi/releases/tag/v1.9.8) (18 December 2026), [AGPL-3.0-or-later](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/LICENSE) per the upstream image label. This repository's MIT licence covers original template contributions only.
- Follow the [installation overview](https://join.piefed.social/docs/installation/), [Docker instructions](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/INSTALL-docker.md), [production guide](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/INSTALL.md) and [scaling notes](https://join.piefed.social/2025/07/09/tuning-piefed-for-scale/).
- Allow at least two CPU cores, 4 GB RAM and 40 GB storage per upstream. Double CPU and RAM above ten users as a starting point. Budget separately for builds, backups, logs and growing media. Measure under your own workload.
- Use a POSIX shell with curl, tar, sed, sha256sum, OpenSSL, Docker Engine with BuildKit and Compose v2 supporting `up --wait`. Use a local Linux container engine. Upstream targets amd64 and arm64. The smoke test also needs Python 3.10+ with Unix PTYs.
- Provide a permanent domain, DNS and a host reverse proxy with valid HTTPS before public use. Allow outbound HTTPS for builds, discovery and federation. Plan SMTP for account recovery.

The [upstream Compose file](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/compose.yaml) builds the application locally. No official prebuilt image was identified in the release instructions. [build.sh](scripts/build.sh) verifies the source archive checksum and builds its runtime target in a temporary directory, away from secrets. It pins the Python base by digest, combines install steps, relies on the archive's executable bits and prepares writable directories for Docker volumes. Application code and startup scripts are unchanged. Upstream permits partial translation compilation. OS and Python packages still resolve at build time, so retain the resulting image for rollback.

We use digest-pinned Docker Official Images for PostgreSQL 17 and Redis 7.2 (a newer line than upstream's 6.2). This stack omits Adminer. Both dependencies are on an internal network with no published ports. Only application services have outbound networking. Keep other workloads off the private network. Redis trusts that network, and the PostgreSQL image gives its bootstrap account administrative privileges. Use a dedicated cluster and restrict Docker access accordingly.

## First deployment

Run all commands from this directory. Use a stable Compose project name throughout, including during restores. Keep the reverse proxy offline until setup and login succeed.

```sh
umask 077
cp .env.example .env
openssl rand -hex 32
openssl rand -hex 32
```

Edit `.env`. Use each output once, one for `SECRET_KEY` and one for `POSTGRES_PASSWORD`. Use hex so the database URL remains valid. Keep the file private, outside logs and version control. Full Compose output and container inspection can expose secrets.

| Setting | Meaning |
| --- | --- |
| SERVER_NAME | Permanent lowercase domain without scheme, path or trailing slash. For throwaway testing only use `127.0.0.1:8030`. Changing the name breaks stored identities and federation. |
| SECRET_KEY | Stable application signing secret. Preserve it across restores. |
| POSTGRES_PASSWORD | Initial database password. Editing the file alone cannot rotate an existing role. Change the role password and configuration together during downtime. |
| WEB_PORT, NOTIFICATIONS_PORT | Loopback ports 8030 and 8040 respectively. Match your proxy and local test URL. |
| GUNICORN_WORKERS, CELERY_CONCURRENCY | Two each by default. Tune for available RAM and database connections. Keep one web container to avoid duplicate cron jobs. |
| MAIL_SERVER, MAIL_PORT, MAIL_USERNAME, MAIL_PASSWORD, MAIL_FROM | Optional SMTP host, port, credentials and authorized sender. Use single quotes around literal values containing dollar signs. |
| MAIL_USE_TLS | Uncomment for STARTTLS. Any set value enables it. Use a suitable mail relay and verify delivery before opening registration. |

```sh
docker compose config --quiet
./scripts/build.sh
./scripts/setup.sh
docker compose up -d --wait --wait-timeout 300
docker compose ps
```

Setup starts only PostgreSQL and Redis and runs a one-off, unpublished web container. Enter a dedicated admin username, email and a unique password from a password manager (at least 20 random characters). Terminal echo is disabled. The script locks setup, checks for an empty schema, runs migrations and then upstream's interactive initializer. **Never run `flask init-db` on existing data. It drops tables.** Repeating setup refuses a populated schema. If interrupted, inspect the database and restore a backup or start with a separate empty project. Do not bypass the check. Starting web before setup can leave a migrated but uninitialized schema.

Check `curl -fsS http://127.0.0.1:8030/health` and `curl -fsS http://127.0.0.1:8040/health`. For a disposable site, sign in at <http://127.0.0.1:8030/auth/login>. For production, first restrict proxy access to the operator and sign in over HTTPS. Check administrator access, registration policy, moderation, mail and federation settings before admitting users. Reserve the administrator for management.

## Routing and operation

Forward the permanent HTTPS host to 127.0.0.1:8030 (Gunicorn port 5000). Preserve Host, set X-Forwarded-Proto and overwrite untrusted forwarded client IP headers. Confirm the detected address at `/test_ip`. Route `/notifications/stream` to 127.0.0.1:8040 (Uvicorn port 8000) with HTTP/1.1, buffering and caching off, and long read timeouts. Review upstream's stream authorization before enabling this route publicly. The stream accepts a user ID. Restrict access at the proxy if needed. Never expose either backend directly.

The web entrypoint migrates on start, refreshes discovery lists and starts Supercronic for the send queue, email, daily maintenance and orphan cleanup. Celery consumes the celery, background and send queues. The alpha API is enabled for clients and smoke checks. Redis DB 0 holds cache and DB 1 brokers work. Monitor disk, queue depth, failed jobs, certificate expiry and memory. Upstream can pause federation around 200 MB Redis usage. Configure host log rotation.

```sh
docker compose logs --tail 100 web worker notifications
docker compose exec worker celery -A celery_worker_docker.celery inspect ping
docker compose exec db psql -U piefed -c 'SELECT name,last_run FROM cron_job_log'
docker compose stats --no-stream
```

Use `docker compose stop` for downtime and `docker compose up -d --wait --wait-timeout 300` to resume. Inspect unhealthy services and fix the cause. The restart policy covers process exits, not a failing health probe. Never use `down -v` on a real instance.

| Volume | Container path | Contents |
| --- | --- | --- |
| database | /var/lib/postgresql/data | PostgreSQL identities, keys, settings and posts |
| media | /app/app/static/media | Shared uploads and cached media |
| queue | /data | Redis append-only files, pending work and cache |
| scratch | /app/app/static/tmp | Shared generated files, rebuildable |
| logs | /app/logs | Shared logs and setup lock |

## Backup and restore

Schedule encrypted off-host backups and rehearse restoration regularly. Block traffic, let queued tasks drain and stop writers. Use a private directory outside the checkout on a filesystem with sufficient space. Run each block in a shell that stops on errors.

```sh
set -eu
umask 077
backup="$HOME/piefed-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir "$backup"
cp .env compose.yaml "$backup/"
docker compose stop web notifications
docker compose stop -t 120 worker
docker compose exec -T db pg_dump -U piefed -Fc piefed > "$backup/db.dump"
docker compose stop redis
docker compose run --rm --no-deps -T --entrypoint tar web -C /app/app/static/media -cf - . > "$backup/media.tar"
docker compose run --rm --no-deps -T --entrypoint tar redis -C /data -cf - . > "$backup/redis.tar"
docker image save -o "$backup/image.tar" piefed:v1.9.8
docker compose exec -T db pg_restore -l < "$backup/db.dump" > /dev/null
tar tf "$backup/media.tar" > /dev/null
tar tf "$backup/redis.tar" > /dev/null
docker compose up -d --wait --wait-timeout 300
```

Retain the matching template revision. Keep dumps, archives and environment together and protected as secrets. Archive logs separately if required. Review stopped jobs before replaying broker data to avoid duplicate deliveries.

Restore to **empty volumes** in an isolated, matching checkout on a separate host. Keep the original offline and restrict outbound traffic during drills so two copies cannot federate. Set `backup` to the absolute backup directory first. Use only trusted archives.

```sh
set -eu
cp "$backup/.env" "$backup/compose.yaml" .
chmod 600 .env
docker image load -i "$backup/image.tar"
docker compose up -d --wait db
docker compose exec -T db pg_restore -U piefed -d piefed --exit-on-error --no-owner < "$backup/db.dump"
docker compose run --rm --no-deps -T --entrypoint tar web -C /app/app/static/media -xf - < "$backup/media.tar"
docker compose run --rm --no-deps -T --entrypoint tar redis -C /data -xf - < "$backup/redis.tar"
docker compose up -d --wait --wait-timeout 300
```

Skip setup. Check the domain, login, representative posts and media, queue processing and cron timestamps before switching traffic. If recovery fails, retain the original volumes for diagnosis and retry with fresh ones.

## Upgrade and rollback

1. Review [release notes](https://codeberg.org/rimu/pyfedi/releases) and [PieFed Meta](https://piefed.social/c/piefed_meta) for required intermediate releases, migration steps and new environment settings. Test on a restored, isolated copy first.
2. Back up as above. Keep maintenance mode active and omit the final startup. Preserve the old image and deployment files. Update the source tag, verified archive hash, base digest and image references together. Review the upstream Dockerfile and script assumptions. Keep database major upgrades separate and follow PostgreSQL's dump/restore or pg_upgrade procedure.
3. Run `docker compose config -q`, `./scripts/build.sh`, `docker compose pull db redis` and `docker compose up -d --wait --wait-timeout 300`. Web runs `flask db upgrade` before Gunicorn. Inspect migration and service logs, verify login, post, media and worker health, then reopen traffic.
4. On failure, stop the upgraded stack. Restore the pre-upgrade image, configuration, database, media and Redis snapshot together into clean volumes. Do not point older code at a migrated schema.

## Validation

After building, run `python3 tests/smoke.py` from this directory. It generates disposable credentials and ports in a random project, exercises the real interactive initializer, checks refusal on repeat, checks service health and private ports, rejects a bad password and uses the alpha API to log in, create a local-only community and publish a post. It queues a real Celery cleanup against an aged, future-scheduled fixture and waits for the scheduled send-queue timestamp to advance. It rechecks login, post, community ID, a shared media marker and Redis after restart and after down/up. Cleanup targets only that project and its volumes. CI repeats configuration, build and smoke checks without deployment credentials.

On 2026-12-21, Docker Engine 29.9.2 and Compose 2.40.3 on Linux amd64 passed configuration checks and the above service, API, background and persistence checks with PostgreSQL 17.12 and Redis 7.2.17. The local build needed a temporary network CA mount. To fit the 8 GB VFS filesystem, the local test used a flattened image with its original Python environment mounted read-only. After adjusting input timing for the terminal prompt, the local test passed unattended, including repeat setup refusal and cleanup. [GitHub Actions](https://github.com/francescoiacono/selfhost-templates/actions/runs/50843296807) independently passed configuration, the complete image build and the same smoke test with the checked-in Compose file.

A custom-format PostgreSQL dump restored into a second disposable database in the same cluster. Queries there confirmed the administrator role assignment, community and test post.

A light-load snapshot with one web worker and one Celery process showed about 730 MiB combined proportional memory across the five services (Linux smaps_rollup, sampled sequentially) and a 16 MB PostgreSQL database. This excludes build space, host overhead and realistic media or federation load. The rootless daemon lacked per-container cgroup accounting.

Unverified areas include full recovery with Redis and media, version upgrades, arm64, browser sessions, public HTTPS, mail delivery, notification delivery, long-period jobs, load and federation. Optional discovery and disposable address list downloads failed local TLS verification. Upstream reported translation errors during compilation. Check all of these before production use. The [Railway notes](platforms/railway/README.md) remain planning only. Recheck marketplace availability and eligibility before considering distribution.
