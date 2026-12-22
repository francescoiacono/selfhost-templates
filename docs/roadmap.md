# Roadmap

Start small: deliver one genuinely useful deployment, validate it, then expand based on measured adoption and support burden.

## Phase 1 — First template

- [x] Select the MIT licence for original repository contributions.
- [x] Review PieFed v1.9.8, licence and upstream production setup.
- [ ] Recheck the release and marketplace gap before publication.
- [x] Build the portable PieFed Compose baseline.
- [x] Exercise clean start, restart, recreation and background processing with the [documented local storage workaround](../templates/piefed/README.md#validation).
- [x] Confirm the complete image in [GitHub Actions](https://github.com/francescoiacono/selfhost-templates/actions/runs/50843296807) and restore a disposable database dump.
- [ ] Rehearse full recovery and version upgrades before production use.
- [x] Add CI for repeatable local validation.
- [x] Build the [Railway IaC draft](../templates/piefed/platforms/railway/README.md) and exercise the combined container locally.
- [x] Verify Railway private dependencies, sealed secrets, gated setup, generated-domain HTTPS login, posting and app restart in Amsterdam.
- [ ] Deploy the final marketplace candidate from scratch without manual storage repair. Verify repeat deployment, recovery and metered costs.
- [ ] Publish after approval and document the listing and observed hosting requirements.

## Phase 2 — Learn and improve

- Review deployment success, active deployments (where available), maintenance, support and resource usage over approximately 30 days.
- Decide whether to improve the first template, try a different app, or stop the experiment.
- Research additional candidates, including community event software and developer utilities. Verify gaps individually; a missing web search result is not conclusive.

## Phase 3 — Cross-platform support

- Assess platform eligibility and technical constraints before choosing the next provider.
- Add one adapter to a validated application at a time.
- Consider Compose-based self-hosting platforms for portability, and marketplace providers for discoverability.
- Only introduce shared generation tooling after repeated implementation reveals clear duplication.

## Non-goals for now

- Building a custom SaaS, billing system, or deployment orchestrator.
- Supporting every provider on day one.
- Maintaining copies of upstream applications or publishing near-identical marketplace listings.
- Optimizing for hosting spend at the expense of users.
