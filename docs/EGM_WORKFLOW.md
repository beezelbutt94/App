# Elephant–Goldfish change protocol for KoShiYam

This is a review protocol, not an installed runtime model. Do not claim tests, deployment, or safety guarantees without evidence.

## 1. Elephant: collect context before editing
- Identify affected component(s): `android/`, `backend/`, `web/`, `scrapers/`, `supabase/`.
- Read existing implementation, tests, CI, deployment and `docs/SETUP.md`.
- Write the user-facing requirement, non-goals, constraints, assumptions, data flows and acceptance criteria.
- For food/allergy, payment, authentication, deletion, or ingestion changes, document threat model and failure behavior.

## 2. Goldfish: review with fresh context
Reviewer should independently challenge:
- Incorrect assumptions and missing edge cases.
- Allergen/diet enforcement, price freshness and provenance, impossible budgets.
- Authentication/authorization, Supabase RLS, secrets and webhook replay/idempotency.
- Refund timing, payment reconciliation, account deletion and privacy.
- Android offline/online divergence, scraper partial failures, operational rollback.
Record each finding as blocking, non-blocking or accepted risk with rationale. A reviewer must not silently approve their own work.

## 3. Implement only scoped changes
- Work on a feature branch and use a pull request.
- Preserve existing contracts unless explicitly changed.
- Avoid direct production mutations and do not expose credentials.
- Add regression tests for every bug and meaningful changed behavior.

## 4. Verify with actual evidence
- Run the affected component's documented lint/typecheck/build/test commands.
- Check integration boundaries and migrations, where applicable.
- Record exact commands, outcomes, environment limitations and unresolved issues.
- Do not equate a README claim with a verified test run.

## 5. PR checklist
- [ ] Requirement and acceptance criteria documented
- [ ] Independent review findings resolved or acknowledged
- [ ] Security, privacy and data integrity reviewed
- [ ] Relevant tests executed and results included
- [ ] Rollback and deployment impact explained
- [ ] No production rollout without required approval

## Initial repository context (from README)
KoShiYam contains Kotlin/Compose Android, TypeScript serverless backend, Next.js web, Python scrapers, Supabase migrations and CI. README-reported test counts and deployment statuses are historical claims pending independent verification.
