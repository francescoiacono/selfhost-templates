# PieFed on Railway

**Draft · tested locally only.** The [portable Compose installation](../../README.md) remains independent. This adapter is for a new, dedicated Railway project. It does not import a live Compose site. There is no published template or supported Railway deployment yet.

## Design

Railway permits [one volume per service](https://docs.railway.com/volumes/reference), disallows replicas with attached volumes and mounts storage [only at runtime](https://docs.railway.com/volumes). Separate web and worker services would see different uploads. Combining them keeps local filesystem semantics, including temporary files, without an object store or shared filesystem service.

| Service | Storage | Network and duties |
| --- | --- | --- |
| piefed | piefed-data at /data | Only custom HTTPS domain, targeting port 8080. Nginx fronts Gunicorn. Celery, Supercronic and Uvicorn share this container. |
| postgres | postgres-data at /var/lib/postgresql/data | Private 5432. PostgreSQL 17.12, cluster under pgdata to avoid filesystem metadata at the volume root. |
| redis | redis-data at /data | Private 6379. Redis 7.2.17 with password and append-only persistence. DB 0 for cache and pub/sub, DB 1 for Celery. |

The [project definition](.railway/railway.ts) uses explicit Docker Official Images matching the Compose digests, instead of database helpers whose provisioning defaults can differ. It declares no database domains or TCP proxies. These are self-managed databases, including patching, backup and recovery. The dedicated PostgreSQL bootstrap role has administrative privileges. Use a separate environment with trusted services only. Keep all services and their volumes in one region.

The [Dockerfile](Dockerfile) installs the same verified PieFed v1.9.8 source, Python base digest, requirements and Supercronic as the portable build. It adds Nginx and a small runtime wrapper. The root entrypoint prepares mount permissions and switches to the unprivileged python account. Tini remains PID 1. Upstream media, temporary files and logs are symlinked to `/data/media`, `/data/tmp` and `/data/logs`. Keep `/data/state` with them. The entrypoint deliberately skips the upstream network downloads for community search and disposable domains. Refresh with `flask populate_community_search` as the application user after verifying outbound access.

Gunicorn and Uvicorn listen only on loopback. Celery consumes the upstream celery, background and send queues. One Supercronic instance runs the upstream schedule. If any required child exits, the supervisor stops the others and fails the deployment process. A worker failure will interrupt web requests. There is no independent scaling or zero-downtime rollout. Keep one replica, disable sleeping and expect downtime on redeploy. Separate services would require a new shared-media design and a single scheduler owner.

## Local validation

Use Docker Engine with BuildKit and Compose v2, Node 24 and npm. From this directory, run

```sh
npm ci --ignore-scripts
npm run check
docker build -t piefed-railway:local .
npm run smoke
```

For a builder behind a TLS inspection proxy, the optional `--secret id=ca,src=/path/to/trusted-ca-bundle` passes a trusted bundle for curl and pip during the build. Avoid disabling TLS checks.

The check type-checks with the pinned official `railway/iac` SDK and evaluates the service definitions offline. The smoke test converts selected SDK fields to a random local Compose project, substituting Docker DNS, test credentials, one Gunicorn and one Celery worker, a test hostname and a random loopback port. It runs the declared database images and Redis command. It never contacts Railway. It cleans up its own volumes on exit. After a forced interruption, inspect `docker compose ls -a` and remove only the matching disposable project.

The local test cannot certify the Railway planner, image references, network, secrets, volume attachment, certificates or billing. Do not point it at deployment credentials.

## Future authorized Railway trial

These steps describe a future trial. **Planning needs an authenticated target. Applying changes can incur charges.** Obtain separate approval before creating or changing Railway resources. No Railway token is required for local checks or CI.

1. Review [Infrastructure as Code](https://docs.railway.com/infrastructure-as-code), the [TypeScript reference](https://docs.railway.com/infrastructure-as-code/reference) and [CLI discovery and flags](https://docs.railway.com/cli/config). The project file lives under this directory. Use Node 24, the locked npm dependencies and Railway CLI 5.91.2 or a compatible later version. Use a new dedicated project and environment. Full-project ownership can delete unrelated resources.
2. In a private deployment checkout, replace `piefed.example.invalid` with a permanent lowercase DNS hostname without a scheme, port or path. Select a region before creating volumes. Keep the file out of public commits once customized. Review the GitHub owner, repository, branch and root directory. The default source requires this adapter to be merged to main. Use a controlled release branch or fork for upgrades. Verify GitHub permissions and that Railway builds this directory's Dockerfile using this directory as context.
3. From this directory run the read-only preview below with the intended target IDs. Check the resource list, private DNS references, generated values, image digests, volume paths, region and costs. Stop on any unexpected deletion, replacement, public database endpoint or secret change.

```sh
railway config plan --file .railway/railway.ts --project "$PROJECT_ID" --environment "$ENVIRONMENT_ID"
```

4. Only after approval, use `railway config apply` with those same file and target flags and review the interactive confirmation. Do not automatically confirm destructive changes. The application refuses the placeholder domain and refuses to initialize without credentials. If a first deployment starts early it should fail closed. Set the variables below on the application service, then redeploy. Keep DNS disconnected until the administrative account exists.
5. Verify the generated secrets and [private networking](https://docs.railway.com/networking/private-networking) on a clean project. Confirm image digest support, Redis shell expansion, private DNS, authentication and no TCP proxies. The database images must listen on Railway's assigned address families. Check the application UID and volume ownership. Inspect the migration result and five child processes before admitting users.
6. Configure the exact DNS records requested by Railway and wait for certificate issuance. Confirm HTTPS login, the administrator role, registration policy, client IP at `/test_ip`, community/post creation, actual media uploads, notifications, mail, queue processing and cron. Recreate each service with its existing volume. Validate backups and monitor costs before considering provider support.

### Secrets and first boot

The SDK requests independent 64-character hex secrets for database authentication, Redis and application signing. It references private service domains and passwords through Railway service variables. Confirm [sealed-variable behavior](https://docs.railway.com/variables) and stable values across reapply before relying on this design. Keep credentials recoverable in an approved vault. Sealed values cannot be read back through the UI or copied into cloned environments. If recovery requires externally held values, provision them from a secret manager and change ownership in the private IaC checkout before first apply. Changing a variable alone does not rotate an existing PostgreSQL role.

Set the following ignored variables **on piefed only** through the secure variable editor. Do not pass secrets in CLI arguments, build args or source files.

| Variable | Value |
| --- | --- |
| INITIAL_ADMIN_NAME | 3–30 lowercase letters, digits or underscores, starting with a letter. Use a dedicated account. |
| INITIAL_ADMIN_EMAIL | Operator's valid email address. |
| INITIAL_ADMIN_PASSWORD | Unique password-manager output, 20–72 bytes, no surrounding whitespace. Seal this value. |
| MAIL_* | Optional [SMTP settings](../../README.md#first-deployment). Configure and test recovery before registration. |

Remove the three bootstrap variables after success and redeploy. They are removed from application child environments before launch. Treat the original container and Railway environment as sensitive until replaced. The file ignores these variables and mail settings on subsequent plans. All other service variables are managed. Tune concurrency in the project definition.

The supervisor takes a volume lock, waits for authenticated Redis and PostgreSQL connections and takes a session-level PostgreSQL advisory lock. A fresh database and unused application state require valid credentials before migrations. The bootstrap feeds them in memory to the pinned upstream CLI and checks the Admin role. Upstream `init-db` **drops tables**. It is used only immediately after migrating a previously empty database. The CLI prompt adapter depends on this exact release. Review it on upgrades.

Later starts require the original domain and a volume marker matching the database site's public-key fingerprint. They run migrations only. A partial setup, missing marker, replacement database or uncoordinated key rotation can block startup. Inspect all three volumes, preserve evidence and restore a consistent backup. Never delete the marker or rerun the initializer to repair a populated instance. Do not run concurrent manual migrations.

### Ingress and health

Railway [terminates TLS](https://docs.railway.com/networking/public-networking/specs-and-limits) and forwards HTTP to Nginx on PORT. Only the configured host is routed to PieFed. Nginx sets the canonical host and HTTPS scheme, uses the edge's X-Real-IP, strips CF-Connecting-IP and limits uploads to 32 MiB. Validate client IP handling at the real edge. Avoid untrusted private peers that could forge edge headers.

Ingress opens after migrations, web and notification checks, Redis connectivity and a targeted Celery ping. The [Railway healthcheck](https://docs.railway.com/deployments/healthchecks) requests `/readyz` with Host `healthcheck.railway.app` and has a 600-second deployment timeout. Once running, this path checks web responsiveness. It cannot detect a stalled worker, a missed cron run or every dependency outage. Monitor queue depth, cron_job_log, failed tasks, Redis memory and disk use separately.

The pinned [notification server](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/fastapi_server.py) accepts a user ID without checking session ownership. It still handles private pub/sub and HTTP dispatch. Nginx denies public `/notifications/stream` and NOTIF_SERVER remains unset. Live browser push is unavailable. Require a verified authorization mechanism before enabling it.

## Recovery and maintenance

Use [Railway volume backups](https://docs.railway.com/volumes/backups) and encrypted off-platform copies. No schedules are provisioned by this draft. Block ingress, drain work and stop piefed before a coordinated backup. Take a custom-format pg_dump of piefed as the piefed role and archive application data including hidden files and state. Stop Redis cleanly before copying its entire data directory including the AOF manifest and segments. Retain the exact image, configuration revision, hostname and recovery secrets. Separate online snapshots need not be mutually consistent.

Restore into isolated empty volumes without external traffic. Restore PostgreSQL with pg_restore --exit-on-error --no-owner into the empty piefed database, restore both filesystems with ownership intact, start the dependencies, then start the matching app without bootstrap variables. Confirm the fingerprint, administrator login, uploaded media and pending jobs before switching traffic. Prevent duplicate delivery and federation from a recovery copy. Never run both copies against the production domain.

Before upgrading, review upstream migrations, CLI prompts and dependency pins. Test on a restored copy, back up, stop writers and review the new plan. Migrations run at app startup because pre-deploy has no mounted volume. Roll back by restoring the entire matched snapshot and prior image. Handle PostgreSQL major changes as separate migrations.

## Provenance and distribution

On 2026-12-21 the [latest stable release](https://codeberg.org/rimu/pyfedi/releases/tag/v1.9.8) was v1.9.8. See [Rimu and contributors' repository](https://codeberg.org/rimu/pyfedi), [installation guide](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/INSTALL-docker.md), [Dockerfile](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/Dockerfile) and [licence](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/LICENSE). Upstream labels PieFed AGPL-3.0-or-later. The MIT licence covers original template contributions. This repository distributes build instructions and no application binary.

Before conveying images, retain upstream notices and licence texts, inventory bundled components and comply with each licence. For covered binaries supply complete corresponding source under AGPL section 6, including exact source, modifications and build/install scripts, with equivalent no-charge access alongside downloads. Preserve change notices and dates for modifications. Treat runtime integration conservatively as a modification and prominently offer all remote users matching source at no charge under section 13, for example through a visible site link. Review the final image, source bundle and component obligations before distribution. A label or moving branch link alone is insufficient.

The [marketplace search](https://railway.com/templates?q=PieFed) returned no matching listing in the reviewed page. This does not prove exclusivity or demand. Recheck [publishing terms](https://docs.railway.com/templates/publish-and-share), [kickback eligibility](https://docs.railway.com/templates/kickbacks), fair use and support capacity before any release. A tested single-volume deployment with guarded setup would be the distinguishing feature. Local testing cannot establish marketplace eligibility. Publication requires separate approval.

## Evidence, sizing and open risks

On 2026-12-21, Node 24 and SDK 3.26.0 passed type and offline resource checks. CLI 5.91.2 confirmed plan file and target flags. No authenticated plan, apply, live deployment or publication was performed.

Docker 29.9.2 and Compose 2.40.3 on Linux amd64 exercised the combined runtime with the pinned private services. The build used a temporary CA bundle. Local execution used a flattened copy of the image filesystem to fit the 8 GB VFS daemon. Missing credentials left the database empty. The test verified migration, setup, wrong-password rejection, admin login, community and post creation, a real Celery cleanup, a scheduled send-queue run, internal notification delivery and rejection of public streaming. Restart and recreation preserved login, content and a media marker. Killing Uvicorn failed the container. Changing the configured hostname refused startup without removing the post. Redis data survived recreation and a fresh application volume was rejected against the populated database. CI builds the ordinary image and checks the same behavior.

A light-load, single-worker sample from Linux smaps_rollup was about 548 MiB proportional memory for piefed, 56 MiB for PostgreSQL and 10 MiB for Redis. The database was 16 MB. These figures exclude production traffic, large uploads and federation. The intended two-worker settings need separate measurement. [Upstream](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/INSTALL.md) suggests at least two cores, 4 GB RAM and eventually 40 GB storage. Monitor each volume independently, particularly logs, media and Redis AOF growth.

[Railway pricing](https://docs.railway.com/pricing/plans) at review time listed standard usage at $10 per GB-month RAM, $20 per vCPU-month, $0.15 per GB-month volume storage and $0.05 per GB egress. Include plan minimums and backups. Three volumes exceed the free project's volume count. Trial and default Hobby sizes offer limited storage headroom. No Railway costs were measured.

Still untested on Railway are the planner's source and digest handling, effective private endpoints, Redis command expansion, generated secret references, mount ownership and durability, healthcheck timing, restart behavior, custom DNS and TLS. Also outstanding are real uploads, SMTP, federation, long-period maintenance, upgrades, backup recovery, arm64 builds, load and sustained cost measurements.
