# KoShiYam design-to-production synchronization — 2026-11-07

## Scope and source of truth
- MagicPath project: `469068301813846016` (KoShiYam — Web & Android Product UX 2026).
- User Web prototype: `469516984409792512`, revision `469732964675244032` (13 consumer **screen concepts**).
- Android prototype: `469516997810618368`, revision `469732972690558976` (5 mobile screens).
- Founder UI: `469517010112499712`, revision `469732983700594688` (**one overview with four categories**, not 13 admin pages).
- Public + authentication + legal pages: `469736535294623744`, revision `469736535294623745`.
- This is a component library/prototype, not an automatically synced GitHub or Vercel deployment. Never ship demo data as real prices.
- The operational center in a different MagicPath project remains separate; do not remove protected admin features, auth, or RBAC.

## Consumer mapping — web
| MagicPath section | Actual Next.js target | Current implementation |
|---|---|---|
| Табло | `/app` | RLS-based SSR page, responsive dashboard layout in PR #213 |
| Седмично меню | `/app/menus`, `/app/menus/[id]` | Index restored in PR #213, detail in main |
| Рецепти | `/app/recipes` | Private draft book in main; broader verified catalog needs production recipe schema |
| Списък за покупки | `/app/shopping` | RLS-based list restored in PR #213; detail list in main |
| Промоции | `/media` | Published, source-attributed brochures in main; cannot claim all promotions integrated |
| Наличности вкъщи | `/app/preferences` | Existing pantry controls; separate screen still design-only |
| Бюджет | `/app` and `/app/preferences` | Existing budget display; full standalone budget UI design-only |
| Домакинство | `/app/preferences` | Existing data summary; full editing remains Android-specific |
| Алергии | `/app/preferences` | Existing allergy summary; validated editor not yet in web |
| Съвети | `/guides` | Existing guides component |
| Общност | `/forum`, `/forum/[id]` | Moderated forum; style aligned in PR #213 |
| Профил | `/app/preferences`, `/app/login` | Auth/household settings; preferred ingredients UI unverified |
| Помощ | `/help` | New FAQ and links in PR #213 |

## Public and account paths
| UI screen | Actual production route | Notes |
|---|---|---|
| Landing | `/`, `/en` | Existing public shared SiteShell and landing |
| Sign in | `/app/login`, `/en/app/login` | Existing Supabase auth, do not replace with prototype |
| Register | `/app/signup`, `/en/app/signup` | Actual registration, requires E2E verification |
| Password reset | `/app/password-reset` | Actual guarded reset flow |
| Auth callback | `/app/auth/callback` | Security-sensitive server route; not a display page |
| Blog | `/blog` | Existing release-based blog (no fabricated announcements) |
| Guides | `/guides` | Existing searchable guides |
| Forum | `/forum` | Moderated published content; PR #213 layout |
| Media / offers | `/media` | Source-attributed approved media; PR #213 layout |
| Help | `/help` | New PR #213 route |
| Legal | `/[doc]`, `/en/[doc]` | Use ONLY verified existing legal content, not MagicPath placeholders |

## Android
The five MagicPath tabs are `Днес`, `Меню`, `Пазаруване`, `Рецепти`, `Профил`. They are visual React prototypes. The Android app uses Jetpack Compose + Room. There is **no automatic JSX-to-Compose conversion**, no APK rewrite, and no signed release on this PR. Maintain the agreed lighter Android scope (no forum, guides or operational console).

## Ready-to-merge gates for PR #213
- Required GitHub Actions contexts green for **exact latest head SHA**, not a previous commit.
- Test `web/test/plannerRoutes.test.ts` and `web/test/unifiedDesignRoutes.test.ts` plus web typecheck/build.
- Browser QA at 360/430/768/1440 width for header, nav, menus, shopping, forum, media, FAQ; verify skip link, focus, error/empty states.
- Two separate signed-in accounts: prove own/shared menu visibility and negative cross-user access with production-equivalent RLS (no service-role client).
- Owner-per-PR exact-SHA merge confirmation per the branch protection and PR completion policy.
- After permitted merge, verify Vercel production deployment source SHA, live routes, no private data leaked. **Do not equate a passing CI build with deployment or acceptance.**

## Remaining blockers outside design
- Production Supabase missing versioned catalog migrations `20261105090000` and `20261105091000` (#182): staging migrations and owner-approved backup/rollback first.
- Founder/auth session policy, Google OAuth callbacks, data deletion, payment acceptance and legal text remain separate gates.
- Signed APK must pass 13 documented release checks, real device install/update and owner sign-off. No bypass.

## Acceptance semantics
A MagicPath design build proves the prototype compiles. It does **not** prove live behavior, API accuracy or a published version. A merged GitHub PR proves only that code entered the branch. Production synchronization is verified only when the matching Vercel deployment and independent runtime tests succeed.
