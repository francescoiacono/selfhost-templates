# Selfhost Templates

A collection of reproducible, one-click deployment configurations for self-hosted open-source applications.

The project is application-first and platform-agnostic: develop and test a portable Docker Compose baseline, then adapt it to individual hosting platforms without duplicating application code.

## Current status

Early development. No templates are ready for production deployment yet.

| Application | Docker Compose | Railway |
| --- | --- | --- |
| PieFed | Planned | Planned |

Railway is the first marketplace target. Additional platforms will be supported when their configurations and deployment tests are ready.

## Design principles

- Prefer official upstream container images and pin tested versions.
- Keep persistent data, network boundaries, and secrets explicit.
- Minimise hosting cost and maintenance without sacrificing reliability.
- Publish only original, tested deployment configurations and respect upstream licences.
- Keep platform-specific differences isolated; do not introduce a generator before real duplication warrants one.

## Contributing

Read [AGENTS.md](AGENTS.md) for repository conventions and [the template standard](docs/template-standard.md) for the release checklist once the project foundation has been reviewed.

Third-party applications retain their own licences. A licence for the original repository contributions will be selected before public template distribution.
