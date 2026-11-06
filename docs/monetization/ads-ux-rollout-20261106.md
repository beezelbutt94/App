# KoShiYam — advertising and quiet notifications (draft, 2026-11-06)

Source of truth: [GitHub #198](https://github.com/beezelbutt94/App/issues/198).

## Scope and rollout
No live ads, ad libraries, new trackers, rewards or API routes are enabled by this change. `web/public/ads.txt` already exists; this does **not** establish active demand, usable eCPM, payment approval or consent. This is a fail-closed contract and one low-risk toast example.

### UX placement matrix
| Surface | Banner | Optional rewarded video | Transient feedback |
|---|---|---|---|
| Public landing footer after core content | At most 1 compact labeled slot after explicit gate | Never | Only dismissible informational details |
| Public blog/article footer | At most 1 contextual labeled slot, never disguised as food promotion | Never | Share/copy confirmation |
| Android discover/settings area | At most 1 compact slot, only with consent and ad-free paid/child exclusions | Separately offered adult-only, never automatic | Lightweight Snackbar |
| Menus, recipes/cooking, allergy details, groceries, prices, budgeting | None | No interruption; offer in a separate benefits screen only | Persistent safety/budget/price warnings; transient confirmation may use Snackbar |
| Auth/signup/recovery, payment, account deletion, Admin and staff | None | None | Keep auth and security failures persistent and accessible |

Never personalize on the basis of child presence, household ages, allergens, budget stress, health or food restrictions. Children listed *as meal participants* are not app ad viewers. Unknown viewer age and child-oriented screens are excluded by default. Subscribers have no ads. User opt-out is respected. Never imitate shopping list controls or a supermarket promotion; no autoplay, popover or interstitial ads. One slot maximum per eligible view with reserved dimensions to avoid cumulative layout shift. At least a 44 CSS px tap target for any dismiss/controls, contrast and screen reader text. Don't show ads on the first impression of onboarding. Prefer no ad over blank intrusive placeholder.

### Economics gate
For each placement, use **observed verified net revenue per offer** (not a published eCPM) after ad network cut, fill, completion, invalid traffic and chargebacks.
- Revenue/offer = valid filled impression probability × valid completed view probability × net revenue per valid completion.
- Cost/offer = expected incremental model inference, matching/scraping, API/storage/compute and abuse/support cost *for the promised reward*; include additional fixed integration operating costs separately in overall break-even.
- Gate: verified revenue/offer > 0; (revenue − cost)/revenue ≥ 30%; sufficient sample and owner-approved pilot; conversion, returning users, crashes, performance and complaints must not worsen materially.
- If revenue, cost, consent, age, device status or owner approval is unknown, show **no ad**. User still gets all base features.
- Do not provide money or external rewards. Reward only in-platform, non-transferable, e.g. **one extra optional menu generation**, not access to nutrition/allergen safety.
- Before integration: provider review, EEA certified CMP for personalized ads, Android UMP consent flow, consent revoke, server-side signed reward verification, idempotent ledger, rate caps, paid entitlements, kill switch, daily fraud/revenue alerts, privacy disclosure.
- Server must validate ad claim independently; never accept a UI event as proof of completed ad.
- Do not activate without actual net payout and incremental cost samples, 13 product release gates and explicit operator sign-off.

### UI guidance — persistent vs transient
Use toast/Snackbar for **ephemeral, low-risk** changes: filters reset, saved setting, successful copy, non-critical import queued. A toast should have polite live announcement, dismissal, automatic expiry and should not steal focus. Don't replace visible link confirmation, signup errors, reset password flow, permission denials, price-provenance notices, food allergies, safety status, grocery quantity warnings or payment detail. Those must remain in-page until resolved. No unrequested popup on first view.

### Architecture seams
- `web/lib/adPolicy.ts` pure, fail-closed eligibility/ROI gate with explicit immutable inputs and tests. It does not send ad requests or store user data.
- Future backend ad reward controller (separate PR): auth session, adult eligibility, consent check, reward ledger and provider SSV signature, `ad_event_id` unique, exact entitlement release once, cost budget and abuse detection. **Not implemented yet.**
- Android: **future separate SDK integration PR**, UMP, test units, benchmarking APK, no production toggle.
- Web: **future separate slot PR**, consent manager and only on low-friction public content views, disabled until approved.
- `web/components/TransientToast.tsx` initial safe feedback component used in grocery filter reset; no global overlay or client-side service worker.

### Tests and acceptance
1. Unit: zero ad eligibility for all missing gates, paid, child/unknown age, unconsented, offline, blocked paths, unknown revenue, negative margins. One positive scenario requires approved measurable revenue and legal readiness.
2. A11y: toast announced once with `role=status`, dismissible via keyboard, max duration, never hides critical content, hidden in print; screen reader and narrow device QA.
3. FinOps: record measured eCPM/fill/completion and actual cost per extra plan; no invented averages; compare retention and support after 7–30 day pilot.
4. Release: review UX, consent, backend fraud resistance and actual Android/browser acceptance; leave flags OFF by default. Document owner GO/NO-GO, rollback and kill-switch test.

## Public read-only UX observations
Read-only browser inspection of [landing](https://koshiyam.app/) and [login](https://koshiyam.app/app/login) at 1280px and 390px on 2026-11-06: no visible ad slot; on mobile navigation hides direct Pricing link; touch targets for header links around 22px. Prefer fixing mobile navigation before ad rollout. Sitelemetry accessibility audit was blocked by account entitlement, not completed.
