# PieFed on Railway

**Draft listing for review** · Community-maintained · Social networking · ActivityPub

Host your own discussion forum with threaded conversations, community moderation and a choice of a Railway hostname or your own domain.

## What runs

PieFed 1.9.8 runs the web app, Celery worker, scheduler and notification process together so they can use the same upload storage. PostgreSQL and Redis each have a private service and dedicated volume. This single-replica layout suits a small community that can tolerate downtime during updates. Expect charges for compute, storage and network usage.

## Before inviting members

Choose a permanent hostname first. Changing it later can break federated identities. Use the [setup guide](README.md) to attach one HTTPS endpoint, initialize the administrator with temporary credentials and verify readiness. Remove those credentials and redeploy before confirming the hostname to open access. Review registration, email, backups and moderation settings. The public notification stream stays disabled.

## Maintenance and support

You operate the application and both databases. Back up the database, uploads, identity marker and required secrets together. Test recovery before upgrades. Report adapter problems in the [template repository](https://github.com/francescoiacono/selfhost-templates/issues) with redacted diagnostics.

[PieFed](https://codeberg.org/rimu/pyfedi) is developed by Rimu and contributors under AGPL-3.0-or-later. This independent template has no upstream endorsement.
