# Template standard

A template is an independently deployable application stack with a portable baseline and optional provider-specific adapters.

## Required files and information

| Item | Requirement |
| --- | --- |
| README | Purpose, upstream repository/docs, licence, tested version, status, dependencies, setup, access, ports, persistent paths, backup/restore, upgrade process and known limitations |
| compose.yaml | A reproducible baseline with pinned images, explicit persistence, private dependency networking and appropriate health checks |
| .env.example | Non-secret example values and the required variable names; document how to obtain or generate secrets |
| scripts/ | Idempotent setup, migration or maintenance scripts where required |
| tests/ | Repeatable smoke checks suitable for local development and CI |
| platforms/<provider>/ | Provider-specific config, deployment instructions, constraints and validation status |

Container and deployment settings must comply with upstream documentation and the provider's current configuration format. If a portable baseline cannot represent a provider's features directly, document the divergence instead of pretending the configurations are equivalent.

## Validation stages

- **Planned:** opportunity or design notes; no executable claim.
- **Draft:** configuration provided but not fully tested.
- **Local tested:** baseline completes the local checks below.
- **Platform tested:** an identified version of the adapter completes the provider checks below.
- **Published:** marketplace listing exists, with its URL and tested version recorded. Publishing alone does not imply support for every use case.

Track these stages independently for local and provider configurations.

## Release checklist

### Research

- [ ] Verify upstream licence and preserve attribution for any distributed materials.
- [ ] Select a maintained, supported release and verify image provenance.
- [ ] Check current marketplace listings, rules and eligibility; identify a genuine gap or distinct user need.
- [ ] Assess realistic deployment cost, storage growth, resource requirements and maintenance obligations; don't promise costs without measurements.

### Local baseline

- [ ] Validate Compose with example/test configuration.
- [ ] Start from an empty disposable environment.
- [ ] Check application readiness, authentication setup and one representative workflow.
- [ ] Verify database/cache connectivity without exposing private ports.
- [ ] Verify required data survives a container restart and recreation.
- [ ] Verify migrations and repeat initialization; document safe backup, restore and upgrade steps.
- [ ] Stop and remove only the disposable test environment.

### Provider adapter

- [ ] Verify the provider's official docs and implement the platform-specific topology.
- [ ] Map generated secrets and private service references correctly.
- [ ] Validate persistent storage, public domain/HTTPS configuration, health checks and expected background jobs.
- [ ] Obtain maintainer approval for billable tests, then test a fresh deployment and restart/persistence.
- [ ] Capture version, test date, commands, outcome, limitations and observed resource consumption.
- [ ] Obtain maintainer approval to publish; record listing URL and any support obligations after publication.

CI should check only what it can actually verify. Start with static Compose validation and disposable smoke tests when the first baseline exists. Do not invoke cloud deploys from pull-request CI by default.
