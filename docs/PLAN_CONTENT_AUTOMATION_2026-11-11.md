# Plan: the three content bots (11 November 2026)

Order agreed with the owner: changelog bot first, then the brochure scraper, then the tips agent. Each bot is
finished only when its checklist is ticked with evidence. Boxes marked **owner** cannot be ticked by an agent.

## Follow list (what is waiting, and on whom)

| # | Item | Waiting on |
| --- | --- | --- |
| F1 | Add `GITHUB_CHANGELOG_TOKEN` (read-only, pull requests and contents of this repository) to the `koshiyam-web` Vercel project | owner |
| F2 | Approve brochure sources chain by chain (terms, robots, permitted method) | owner |
| F3 | Approve the list of sites the tips agent may read, and name the reviewer | owner |
| F4 | Decide where reviewed tips are stored (new table and policies = a production migration) | owner |
| F5 | Bulgarian wording for changelog posts (titles are the developers' English today) | decision needed |

## Bot 1 — Changes and improvements

Every pull request merged into `main` becomes a post on `/changelog`, grouped by day as a storyline.

- [x] Posts built from merged pull requests, with the merge commit as evidence — `web/lib/changelogFeed.ts`
- [x] Docs, tests, CI, dependency bumps, release candidates and bot pull requests left out
- [x] Security fixes announced without their details
- [x] "Deployed" shown only in production built from `main`, for changes not newer than the built commit; everything else listed as waiting
- [x] No token or a GitHub failure gives the empty state, never invented entries
- [x] Storyline page and styles — `web/app/(bg)/changelog/page.tsx`
- [x] Tests against 40 real merged pull requests — `web/test/changelogFeed.test.ts` (19 tests)
- [ ] **owner** F1: token added in Vercel
- [ ] Seen working on the production site after F1
- [ ] Android releases included (needs a verified source for which APK is live)
- [ ] F5: Bulgarian wording

## Bot 2 — Brochures

Brochures are refreshed on a schedule set by their own dates; prices are already refreshed daily by the scrapers.

- [x] One schedule rule for site and scheduler: the day after a brochure ends, the first day of an upcoming one, daily when a chain has none running
- [x] `/brochures` page: brochures per shop, state and next change — `web/lib/brochureSchedule.ts`, `web/test/brochureSchedule.test.ts`
- [x] Scheduler for the scrapers, every source disabled by default — `scrapers/koshiyam_scrapers/brochure_schedule.py`, `scrapers/tests/test_brochure_schedule.py`
- [x] **owner** F2: Kaufland, Lidl, BILLA, METRO and T Market approved on 12 November 2026 (sources stay disabled until each chain's terms of use are read)
- [x] Page reader that turns the validity periods written on a chain's brochure page into review drafts — `scrapers/koshiyam_scrapers/brochure_fetch.py`, `scrapers/tests/test_brochure_fetch.py`
- [ ] Per-chain adapters. On 12 November 2026 only Lidl's page carried its dates as text. Kaufland (leaflets.kaufland.com, per store), BILLA (view.publitas.com), METRO and T Market draw their brochures in a separate viewer, so each needs its own adapter and a robots and terms check of that viewer's host
- [ ] Fetched brochures saved as `review`, published by an admin (table `media_library` already has the status)
- [ ] Scheduler called from the daily scraper run; an empty or failed fetch never retires a running brochure
- [ ] Brochure offers linked to price rows (promotion validity) and checked against the daily price data
- [ ] Seen with real data on the production site

## Bot 3 — Tips and techniques

An agent drafts short tips in its own words with a link to the source; a person publishes.

- [x] `/tips` page with categories and search (from #250)
- [x] Gate every draft must pass before review: source required, own wording (no more than 7 consecutive words shared with a source), known category, length limits, no health or allergen claims — `web/lib/tipDraft.ts`, `web/test/tipDraft.test.ts`
- [x] The agent can only produce `review` items; unpublished items never reach the page
- [ ] **owner** F3: approved sources and reviewer
- [ ] **owner** F4: storage decision and migration
- [ ] Collector for approved sources, with rate limits and robots rules
- [ ] Drafting step (model call with a cost limit), output run through the gate
- [ ] Review screen in admin: approve, edit, reject, withdraw
- [ ] First ten tips reviewed and published

## Design sync (running alongside)

- [x] MagicPath tokens, serif titles, focus, 44px buttons, 20px cards — `docs/DESIGN_SYSTEM.md`
- [x] Green side navigation for the signed-in desktop shell (1100px and wider; current page marked)
- [ ] Landing page palette and hero
- [ ] Cost card (confirmed / estimated / unknown), day strip, swap dialog
- [ ] Phone check of every signed-in screen with a real account
