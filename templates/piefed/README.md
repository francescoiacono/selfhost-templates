# PieFed

**Status: planned — no runnable configuration is provided yet.**

PieFed is a federated discussion and community platform. The initial experiment is to package a practical, repeatable installation, beginning with Docker Compose and then adapting it to Railway.

## Upstream sources

- Website: https://join.piefed.social/
- Source: https://codeberg.org/rimu/pyfedi
- Installation: https://join.piefed.social/docs/installation/
- Scaling notes: https://join.piefed.social/2025/07/09/tuning-piefed-for-scale/

## Discovery

- Railway's public marketplace search for `PieFed` returned no templates on 2026-12-21. Check again before publishing; this does not establish exclusivity or demand.
- The upstream installation and scaling guidance describes PostgreSQL, Redis and Celery background work.
- The upstream release, licence, exact production topology, image provenance, persistent paths, storage/backup requirements and supported initialization procedure must be verified before writing deployable configuration.

## Proposed baseline

Use the supported upstream production Compose deployment as the reference, minimizing custom code. The likely topology includes a web service, PostgreSQL, Redis and background tasks; confirm exact services, shared-media requirements, database migrations, scheduled jobs and domain setup against the selected release.

## Acceptance criteria

- [ ] Verify upstream release, licence and official image/build path.
- [ ] Write portable Compose and documented example environment.
- [ ] Create initial administrator securely and verify login.
- [ ] Create a community and test posting using disposable data.
- [ ] Verify web, queue, and background jobs; verify federation as appropriate in a separately authorized public-domain test.
- [ ] Restart/recreate services and confirm state persists.
- [ ] Document upgrades, backup/restore and measured test resource requirements.
- [ ] Validate the Railway adapter separately before publishing.

See [the template standard](../../docs/template-standard.md) and [Railway design notes](platforms/railway/README.md).
