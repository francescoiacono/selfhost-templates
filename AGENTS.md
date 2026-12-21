# Agent instructions

## Purpose

Maintain an application-first collection of self-hosting deployment templates. Railway is the first distribution target, but the core repository remains platform-independent. Prefer incremental, tested changes over speculative abstractions.

## Repository conventions

- Place each application in `templates/<app-slug>/`.
- Keep a portable `compose.yaml` and `.env.example` alongside its README once implemented. Use `scripts/` and `tests/` when necessary.
- Put provider-specific config and deployment instructions under `platforms/<provider>/`. Share upstream image versions and application initialization logic where practicable.
- Do not create placeholders for unsupported providers or claim an adapter is working until validated.
- Use small, focused pull requests. Preserve upstream attribution and licence notices; check the upstream licence and platform publishing rules before distributing configurations. Original repository contributions use the MIT licence; third-party materials retain their upstream licences. Do not change the repository licence without maintainer agreement.

## Workflow for each template

1. Read official upstream documentation and identify a supported release, image, licence, dependencies, storage, initialization and upgrade instructions.
2. Confirm the target marketplace gap and identify why a new template would be useful. Do not duplicate existing listings.
3. Build a portable Docker Compose baseline. Prefer unmodified upstream images; use a thin wrapper only when justified and documented.
4. Validate configuration and run a clean-start smoke test, including user setup, restart persistence and relevant background services.
5. Add the first provider adapter using that provider's current official specification. Reuse common assets where possible; document meaningful deviations.
6. Test provider-specific functionality before calling it supported. Record what was actually tested and what remains unknown.
7. Open a pull request with the changes, checks, source references and remaining risks.

## Security and reliability

- Never commit real secrets, tokens, passwords, private deployment URLs, or application data. Provide placeholders and documented secret generation.
- Restrict database/cache ports to internal traffic. Expose only intended public endpoints. Require secure admin setup before exposing the app.
- Pin tested image versions; avoid floating tags where practical. Record licence and source references.
- Health checks and restart behaviour must reflect the actual application. Treat migrations as potentially destructive; document backup/restore and upgrade procedures.
- Timeouts, retries, initial setup and migrations must behave safely on repeated deployment. Avoid unnecessary resource consumption.
- Run checks using disposable test data; never delete production resources or use paid resources, publish a marketplace template, or expose a live service without explicit maintainer authorization.

## Definition of done

Follow [docs/template-standard.md](docs/template-standard.md). An untested configuration is a draft, not a supported template. Report checks honestly; do not fake results or describe planned support as available.
