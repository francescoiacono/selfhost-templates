# Selfhost Templates

A collection of reproducible deployment configurations for self-hosted open-source applications.

Develop and test a portable Docker Compose baseline, then adapt it to hosting platforms while keeping application-specific knowledge in one place.

## Template catalogue

| Application | Docker Compose | Railway |
| --- | --- | --- |
| [PieFed](templates/piefed/README.md) | Local tested | [Draft](templates/piefed/platforms/railway/README.md) |

PieFed has passed the portable Compose smoke tests. The Railway draft passed a live generated-domain trial after manual storage setup. A clean template installation and publication remain pending.

## Repository layout

```text
templates/<application>/
  README.md
  compose.yaml                 # Portable baseline (when implemented)
  .env.example                 # Defaults/placeholders, never real credentials
  scripts/                     # Shared initialization and maintenance
  tests/                       # Application-specific smoke tests
  platforms/<platform>/         # Platform-specific configuration and notes
docs/
  template-standard.md
  roadmap.md
```

Only create directories and files when they are needed.

## Principles

- Prefer official upstream images and pin tested versions.
- Make persistent storage, network boundaries and required configuration explicit.
- Keep deployments affordable without sacrificing security or correctness.
- Publish original deployment configurations, not duplicate marketplace listings.
- Add new platform adapters incrementally rather than inventing a deployment generator up front.

## Contributing

Read [AGENTS.md](AGENTS.md), the [template standard](docs/template-standard.md) and the [roadmap](docs/roadmap.md).

## Licence

Original contributions to this repository are licensed under the [MIT License](LICENSE). Third-party applications, container images and other upstream materials retain their own respective licences.
