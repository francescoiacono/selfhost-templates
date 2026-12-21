# PieFed on Railway

**Status: planned; not deployed or published.**

## References

- Template creation: https://docs.railway.com/templates/create
- Infrastructure as Code: https://docs.railway.com/infrastructure-as-code/reference
- Marketplace rules and kickbacks: https://docs.railway.com/templates/kickbacks

## Adapter requirements

- Begin only after the portable Compose deployment has passed its local smoke tests.
- Translate the verified upstream topology into Railway's current project-level Infrastructure as Code format (`.railway/railway.ts`), using a dedicated working directory and verifying CLI configuration paths during implementation.
- Use provider service references for database and cache, generate secrets securely, configure only the intended public endpoint, and document domain/HTTPS setup before federation.
- Verify provider volume semantics and any shared media requirement. Do not assume separate service volumes behave like Compose's shared volumes.
- Check initialization, migration, worker and health-check semantics against the current Railway docs.
- Measure real usage in an explicitly approved, disposable test project, confirm restart persistence and document limitations.
- Recheck the marketplace and licence eligibility immediately before publishing.

This folder is a design note only. No `railway.ts` or deploy button is provided until the adapter is implemented and tested.
