# Roadmap

Start small: deliver one genuinely useful deployment, validate it, then expand based on measured adoption and support burden.

## Phase 1 — First template

- [x] Select the MIT licence for original repository contributions.
- [ ] Verify PieFed's upstream release, licence, official setup and marketplace gap again before publication.
- [ ] Build the portable PieFed Compose baseline.
- [ ] Run clean-start, restart/persistence and background-task smoke tests.
- [ ] Add CI for repeatable local validation.
- [ ] Add and validate a Railway adapter using the current Infrastructure as Code specification.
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
