# PieFed on Railway

**Draft · live trial completed with manual volume setup.** The [portable Compose installation](../../README.md) remains independent. This adapter is for a new, dedicated Railway project. It does not import a live Compose site. There is no published template or supported Railway deployment yet.

## Design

Railway permits [one volume per service](https://docs.railway.com/volumes/reference), disallows replicas with attached volumes and mounts storage [only at runtime](https://docs.railway.com/volumes). Separate web and worker services would see different uploads. Combining them keeps local filesystem semantics, including temporary files, without an object store or shared filesystem service.

| Service | Storage | Network and duties |
| --- | --- | --- |
| piefed | piefed-data at /data | One generated or custom HTTPS domain, targeting port 8080. Nginx fronts Gunicorn. Celery, Supercronic and Uvicorn share this container. |
| postgres | postgres-data at /var/lib/postgresql/data | Private 5432. PostgreSQL 17.12, cluster under pgdata to avoid filesystem metadata at the volume root. |
| redis | redis-data at /data | Private 6379. Redis 7.2.17 with password and append-only persistence. DB 0 for cache and pub/sub, DB 1 for Celery. |

The [project definition](.railway/railway.ts) uses explicit Docker Official Images matching the Compose digests, instead of database helpers whose provisioning defaults can differ. It declares no database domains or TCP proxies. These are self-managed databases, including patching, backup and recovery. The dedicated PostgreSQL bootstrap role has administrative privileges. Use a separate environment with trusted services only. Keep all services and their volumes in one region.

The [Dockerfile](Dockerfile) installs the same verified PieFed v1.9.8 source, Python base digest, requirements and Supercronic as the portable build. It adds Nginx and a small runtime wrapper. The root entrypoint prepares mount permissions and switches to the unprivileged python account. Tini remains PID 1. Upstream media, temporary files and logs are symlinked to `/data/media`, `/data/tmp` and `/data/logs`. Keep `/data/state` with them. The entrypoint deliberately skips the upstream network downloads for community search and disposable domains. Refresh with `flask populate_community_search` as the application user after verifying outbound access.

Gunicorn and Uvicorn listen only on loopback. Celery consumes the upstream celery, background and send queues. One Supercronic instance runs the upstream schedule. If any required child exits, the supervisor stops the others and fails the deployment process. A worker failure will interrupt web requests. There is no independent scaling or zero-downtime rollout. Keep one replica, disable sleeping and expect downtime on redeploy. Separate services would require a new shared-media design and a single scheduler owner.

### Placement and storage

Choose the shared `region` in the private definition before planning. Each service requests one replica through `multiRegionConfig` in its volume region. Check all six live placements before bootstrap. A service-level `deploy.region` alone let Railway use its US default in the trial, even though the SDK returned the requested Amsterdam value.

The definition requests 5,000 MB per volume, matching the observed Hobby allocation. Check plan limits first. On existing deployments preserve actual sizes and names. Never shrink, move or recreate populated volumes to clear planner differences. If an apply fails, inspect the live inventory and run a fresh plan before retrying. Stop if any existing data could be detached, replaced or reset.

## Local validation

Use Docker Engine with BuildKit and Compose v2, Node 24, npm and Python 3. From this directory, run

```sh
npm ci --ignore-scripts
npm run check
docker build -t piefed-railway:local .
npm run smoke
```

Railway rejects Dockerfile secret mounts even when optional. Use a builder with a trusted network path for package downloads. Do not disable TLS verification.

The check tests hostname validation, type-checks with the pinned official `railway/iac` SDK and evaluates the service definitions offline. The smoke test converts selected SDK fields to a random local Compose project, substituting Docker DNS, test credentials, one Gunicorn and one Celery worker, simulated Railway hostnames and a random loopback port. It runs generated and custom sites in separate projects, verifies refusal before bootstrap, checks the health-only gate and then explicitly enables traffic after removing credentials. It runs the declared database images and Redis command. It never contacts Railway. It cleans up its own volumes on exit. After a forced interruption, inspect `docker compose ls -a` and remove only the matching disposable project.

The local test cannot certify the Railway planner, image references, network, secrets, volume attachment, certificates or billing. Do not point it at deployment credentials.

## Choosing a permanent hostname

**Generated is the default for new sites.** No purchased DNS name is required. A generated Railway URL is public and becomes part of every local federation identity. Choose a custom domain before first boot if you need control of the name outside Railway. Changing either kind of hostname later is refused, even when the replacement endpoint is valid. Never delete or regenerate a populated site's domain as a troubleshooting step.

The [IaC reference](https://docs.railway.com/infrastructure-as-code/reference#custom-domains) excludes generated service domains. On 2026-12-22 the offline SDK 3.26.0 check confirmed that `domains` produces `networking.customDomains`. The default application definition therefore omits domains and SERVER_NAME. [CLI 5.91.2](https://github.com/railwayapp/cli/blob/v5.91.2/src/commands/config/mod.rs#L1942) omits service domains on import. Its [planner](https://github.com/railwayapp/cli/blob/v5.91.2/src/iac/change_set.rs#L1235-L1260) also diagnoses attempts to register a missing custom domain on an existing service. Attach the endpoint separately. Neither an SDK object nor an empty networking block proves what routes exist on Railway.

The [variable reference](https://docs.railway.com/variables/reference#railway-provided-variables) describes RAILWAY_PUBLIC_DOMAIN as the public service or customer domain. It does not promise a value before attachment or a selection order among multiple endpoints. Use one public endpoint on piefed only. Never set this Railway-provided variable yourself. The runtime accepts a single lowercase label under `.up.railway.app` by default. A custom hostname requires an exact SERVER_NAME match. Schemes, ports, paths, whitespace, case differences, malformed labels, reserved names and placeholders fail before migrations. The resolved bare hostname is used for PieFed, CORS, Nginx and both health routes.

## Review plan for [trial #7](https://github.com/francescoiacono/selfhost-templates/issues/7)

This is a two-phase setup with a separate decision to admit users. **No live plan, provisioning, domain attachment or exposure is authorized by these instructions.** Agree the target, budget limit, duration, region, hostname strategy and shutdown owner first. Obtain approval for authenticated planning and a separate approval for any billable changes. Recheck merged CI, the release and marketplace rules.

### 1. Prepare the endpoint with ingress closed

1. Use a private checkout and a fresh dedicated environment. Review [project ownership](https://docs.railway.com/infrastructure-as-code) and the [CLI flags](https://docs.railway.com/cli/config). Select the region and verify the GitHub branch contains the reviewed adapter and builds this directory. Keep PIEFED_PUBLIC_HOST and all INITIAL_ADMIN_* variables absent. For a new service, start with the unmodified domain-free definition for either path. For an existing custom site, preserve its exact custom setting as described below **before planning**.
2. Only in the approved planning session, preview from this directory. Require exactly the three services and volumes above, private dependencies, expected secret references and no unexpected routes, deletion, volume replacement or secret rotation. Review a fresh plan before each apply. Never confirm destructive changes automatically.

```sh
railway config plan --file .railway/railway.ts --project "$PROJECT_ID" --environment "$ENVIRONMENT_ID"
```

3. After provisioning approval, use the same target flags for a reviewed interactive apply. Early application starts should fail closed without a domain or bootstrap credentials. Confirm service creation and private connectivity independently. If Railway requires a healthy deployment before allocating a name, stop and review the workflow. Never initialize against a temporary hostname.
4. Obtain explicit approval to attach a public endpoint, even while the app is gated. In **piefed → Settings → Networking**, choose **Generate Domain** targeting port 8080. The [CLI equivalent](https://docs.railway.com/cli/domain) is `railway domain --service piefed --port 8080` with no domain argument in the verified project and environment. This command **creates** a domain. Use the dashboard or `railway domain list` to inspect an existing one. Record the exact assigned hostname privately and agree that permanent name with the maintainer before initialization.
5. **Custom alternative** — skip generation. Attach the owned hostname on port 8080 in the dashboard, follow Railway's DNS instructions and check certificate issuance. In the private IaC file pass that exact hostname as the sole argument to `configuration()` in the default export. This supplies the existing custom route and matching SERVER_NAME together. Review the resulting plan before applying. Never pass a generated hostname as an IaC custom domain.
6. Confirm one endpoint, the correct target port, certificate, no database/cache domains or proxies and an exact RAILWAY_PUBLIC_DOMAIN on the application deployment. Inspect just that variable, never dump the environment. If absent or stale, review a fresh deployment after attachment. Stop if still ambiguous. No request Host header, private address or guessed URL can substitute.

### 2. Bootstrap, verify and authorize access

1. Keep PIEFED_PUBLIC_HOST absent. Set the three temporary credentials below and start the application with the confirmed domain. Failed validation or initialization must leave the listener closed. Verify the stored instance domain, identity marker and admin role. After internal readiness, `/readyz` should return 200, ordinary site and login requests 503 and the stream 403. Check these from the public edge. The gate controls incoming HTTP only. Isolate outgoing mail and federation during the trial.
2. Remove **all** INITIAL_ADMIN_* variables and redeploy. Verify the same identity and closed routes. Review login and registration policy through a trusted private operator session. Obtain separate maintainer approval for user traffic. Only then set the ignored service variable PIEFED_PUBLIC_HOST to the exact permanent hostname and redeploy. A mismatched confirmation, remaining bootstrap variables or a fresh database prevents opening. Verify the previous deployment has stopped. To close access again, remove the confirmation, redeploy and check for 503. Disconnect public routing immediately if traffic still gets through.
3. Complete #7's checks for edge IPs, HTTPS login, actual uploads, SMTP, controlled federation, restart persistence, cost and recovery. Verify the generated domain survives a reapply before trusting that workflow. Domain allocation timing, variable refresh, custom-domain reconciliation and routing during failed rollouts remain Railway-only questions.

### Future marketplace inputs

Offer generated hosting by default and an optional owned hostname, plus region and temporary admin credentials. Explain permanence, the public endpoint and the separate post-bootstrap approval. Never prefill a domain, password or ingress confirmation. Keep generated dependency secrets and platform variables out of buyer inputs. Do not promise one-click installation or list this draft before an approved end-to-end trial.

### Secrets and first boot

The SDK requests independent 64-character hex secrets for database authentication, Redis and application signing. It references private service domains and passwords through Railway service variables. Confirm [sealed-variable behavior](https://docs.railway.com/variables) and stable values across reapply before relying on this design. Keep credentials recoverable in an approved vault. Sealed values cannot be read back through the UI or copied into cloned environments. If recovery requires externally held values, provision them from a secret manager and change ownership in the private IaC checkout before first apply. Changing a variable alone does not rotate an existing PostgreSQL role.

Set the following ignored variables **on piefed only** through the secure variable editor. Do not pass secrets in CLI arguments, build args or source files.

| Variable | Value |
| --- | --- |
| INITIAL_ADMIN_NAME | 3–30 lowercase letters, digits or underscores, starting with a letter. Use a dedicated account. |
| INITIAL_ADMIN_EMAIL | Operator's valid email address. |
| INITIAL_ADMIN_PASSWORD | Unique password-manager output, 20–72 bytes, no surrounding whitespace. Seal this value. |
| MAIL_* | Optional [SMTP settings](../../README.md#first-deployment). Configure and test recovery before registration. |

Remove the three bootstrap variables after success and redeploy. They are removed from application child environments before launch. Treat the original container and Railway environment as sensitive until replaced. The file ignores these variables, PIEFED_PUBLIC_HOST and mail settings on subsequent plans. All other service variables are managed. Tune concurrency in the project definition.

The supervisor takes a volume lock, waits for authenticated Redis and PostgreSQL connections and takes a session-level PostgreSQL advisory lock. A fresh database and unused application state require valid credentials before migrations. The bootstrap feeds them in memory to the pinned upstream CLI and checks the Admin role. Upstream `init-db` **drops tables**. It is used only immediately after migrating a previously empty database. The CLI prompt adapter depends on this exact release. Review it on upgrades.

Later starts require the original domain and a volume marker matching the database site's public-key fingerprint. They run migrations only. A partial setup, missing marker, replacement database or uncoordinated key rotation can block startup. Inspect all three volumes, preserve evidence and restore a consistent backup. Never delete the marker or rerun the initializer to repair a populated instance. Do not run concurrent manual migrations.

### Ingress and health

Railway [terminates TLS](https://docs.railway.com/networking/public-networking/specs-and-limits) and forwards HTTP to Nginx on PORT. Only the configured host is routed to PieFed. Nginx sets the canonical host and HTTPS scheme, uses the edge's X-Real-IP, strips CF-Connecting-IP and limits uploads to 32 MiB. Validate client IP handling at the real edge. Avoid untrusted private peers that could forge edge headers.

The health listener starts after migrations, web and notification checks, Redis connectivity and a targeted Celery ping. The [Railway healthcheck](https://docs.railway.com/deployments/healthchecks) requests `/readyz` with Host `healthcheck.railway.app` and has a 600-second deployment timeout. This path checks web responsiveness even while normal traffic is blocked. Unknown hosts receive 404. It cannot detect a stalled worker, a missed cron run or every dependency outage. Monitor queue depth, cron_job_log, failed tasks, Redis memory and disk use separately.

The pinned [notification server](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/fastapi_server.py) accepts a user ID without checking session ownership. It still handles private pub/sub and HTTP dispatch. Nginx denies public `/notifications/stream` and NOTIF_SERVER remains unset. Live browser push is unavailable. Require a verified authorization mechanism before enabling it.

## Recovery and maintenance

Use [Railway volume backups](https://docs.railway.com/volumes/backups) and encrypted off-platform copies. No schedules are provisioned by this draft. Block ingress, drain work and stop piefed before a coordinated backup. Take a custom-format pg_dump of piefed as the piefed role and archive application data including hidden files and state. Stop Redis cleanly before copying its entire data directory including the AOF manifest and segments. Retain the exact image, configuration revision, hostname and recovery secrets. Separate online snapshots need not be mutually consistent.

Restore into isolated empty volumes without external traffic. Restore PostgreSQL with pg_restore --exit-on-error --no-owner into the empty piefed database, restore both filesystems with ownership intact, start the dependencies, then start the matching app with the original endpoint, no bootstrap variables and PIEFED_PUBLIC_HOST unset. Confirm the fingerprint, administrator login, uploaded media and pending jobs before switching traffic. Prevent duplicate delivery and federation from a recovery copy. Never run both copies against the production domain.

Before upgrading, review upstream migrations, CLI prompts and dependency pins. Test on a restored copy, back up, stop writers and review the new plan. Migrations run at app startup because pre-deploy has no mounted volume. Roll back by restoring the entire matched snapshot and prior image. Handle PostgreSQL major changes as separate migrations.

## Provenance and distribution

On 2026-12-21 the [latest stable release](https://codeberg.org/rimu/pyfedi/releases/tag/v1.9.8) was v1.9.8. See [Rimu and contributors' repository](https://codeberg.org/rimu/pyfedi), [installation guide](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/INSTALL-docker.md), [Dockerfile](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/Dockerfile) and [licence](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/LICENSE). Upstream labels PieFed AGPL-3.0-or-later. The MIT licence covers original template contributions. This repository distributes build instructions and no application binary.

Before conveying images, retain upstream notices and licence texts, inventory bundled components and comply with each licence. For covered binaries supply complete corresponding source under AGPL section 6, including exact source, modifications and build/install scripts, with equivalent no-charge access alongside downloads. Preserve change notices and dates for modifications. Treat runtime integration conservatively as a modification and prominently offer all remote users matching source at no charge under section 13, for example through a visible site link. Review the final image, source bundle and component obligations before distribution. A label or moving branch link alone is insufficient.

The [marketplace search](https://railway.com/templates?q=PieFed) returned no matching listing in the reviewed page. This does not prove exclusivity or demand. Recheck [publishing terms](https://docs.railway.com/templates/publish-and-share), [kickback eligibility](https://docs.railway.com/templates/kickbacks), fair use and support capacity before any release. A tested single-volume deployment with guarded setup would be the distinguishing feature. Local testing cannot establish marketplace eligibility. Publication requires separate approval.

## Evidence, sizing and open risks

On 2026-12-21, Node 24 and SDK 3.26.0 passed type and offline resource checks. CLI 5.91.2 confirmed plan file and target flags. The following day, an authorized trial used a dedicated environment and the generated-domain flow.

**Live results (2026-12-22).** The first application build failed because Railway rejected the optional Dockerfile secret mount. With the mount removed and explicit replica placement, the branch built successfully. Reusing the trial environment after cleanup produced a partial apply with three services and no volumes. The CLI did not explain the failure. Railway accepted separately attached volumes with suffixed names. All three services and all three mounts then ran in Amsterdam. Matching the actual names and sizes in the private definition produced a no-change plan. A plan alone cannot validate a reapply.

PostgreSQL and Redis had no public domains or TCP proxies. Railway marked all three generated secrets sealed. Migrations ran and Celery answered a ping. HTTPS returned 200 for readiness, 503 for the site and login and 403 for the notification stream. The gate remained closed after removing temporary credentials and redeploying. During the test window, the API reported closed registration and an administrator. An incorrect password returned 400 and a correct password returned 200. Creating a local-only community and post succeeded. The same login and post read passed after an application restart.

**Publication gate.** [Railway requires a working deployment from scratch without manual fixes](https://docs.railway.com/templates/publish-and-share#publishing-terms). Test the final template itself in a fresh environment. Do not publish based on the manually recovered installation. See the [listing draft](MARKETPLACE.md).

Docker 29.9.2 and Compose 2.40.3 on Linux amd64 exercised the combined runtime with the pinned private services. The build used a temporary CA bundle. Local execution used a flattened copy of the image filesystem to fit the 8 GB VFS daemon. Missing credentials left the database empty. The test verified migration, setup, wrong-password rejection, admin login, community and post creation, a real Celery cleanup, a scheduled send-queue run, internal notification delivery and rejection of public streaming. Restart and recreation preserved login, content and a media marker. Killing Uvicorn failed the container. Changing the configured hostname refused startup without removing the post. Redis data survived recreation and a fresh application volume was rejected against the populated database. CI builds the ordinary image and checks the same behavior.

A light-load, single-worker sample from Linux smaps_rollup was about 548 MiB proportional memory for piefed, 56 MiB for PostgreSQL and 10 MiB for Redis. The database was 16 MB. These figures exclude production traffic, large uploads and federation. The intended two-worker settings need separate measurement. [Upstream](https://codeberg.org/rimu/pyfedi/src/tag/v1.9.8/INSTALL.md) suggests at least two cores, 4 GB RAM and eventually 40 GB storage. Monitor each volume independently, particularly logs, media and Redis AOF growth.

[Railway pricing](https://docs.railway.com/pricing/plans) at review time listed standard usage at $10 per GB-month RAM, $20 per vCPU-month, $0.15 per GB-month volume storage and $0.05 per GB egress. Include plan minimums and backups. Three volumes exceed the free project's volume count. Trial and default Hobby sizes offer limited storage headroom. No Railway costs were measured.

Outstanding Railway tests include automatic storage provisioning with the final settings, identity across reapply, database and Redis restarts, forwarded client IPs, custom DNS and TLS, uploads, SMTP, federation, long-period maintenance, upgrades, full backup recovery, arm64 builds, load and sustained costs. The trial tested the HTTPS API and application restart. Browser sessions and worker task completion still need live verification.
