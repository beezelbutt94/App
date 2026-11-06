# KoShiYam — Public news automation

## Sources and release gate

The **News** page at `/blog` presents two verified channels, refreshed server-side every 10 minutes:

1. **Changes & versions** — non-draft, non-prerelease GitHub Releases from `beezelbutt94/App`. A release must be published after its normal build/release acceptance process; publishing the release makes the announcement visible automatically.
2. **Maintenance** — GitHub issues explicitly labeled `maintenance-announcement`. The public issue body must contain `START: YYYY-MM-DDTHH:mm:ss+02:00` and `END: ...`; an invalid or reversed window is rejected. The issue title, created time and official source link appear on the website. Closed notices are marked completed.

The maintenance label must exist in repository Settings -> Issues -> Labels, but the issue template must NEVER pre-assign it. Newly submitted notices are proposals, not approved announcements. An authorized maintainer must review the schedule and content, **create a new issue authored by repository owner `beezelbutt94`**, and manually add `maintenance-announcement` to publish. Merely labeling a user-authored proposal is insufficient: the original author could later change its schedule or title without approval. Owner-authored notices remain owner-controlled. Only operators with repository labeling permission can approve notices; never grant issue authors a route to self-label official announcements. Do not publish placeholder hours, tokens, incident private details or unapproved outage reports. A maintainer-applied label is the approval/publish action; there is no automatic prediction of downtime.

Only the GitHub release and issue feeds are fetched. No user forum posts, unapproved drafts or arbitrary domains are published. GitHub response errors produce empty-state UI, never fabricated notices.

## Verifications before merge

- [ ] Build Next.js and run `web/test/publicUpdates.test.ts`.
- [ ] Issue template has no automatic `maintenance-announcement` publication label. A maintainer manually approves and labels a future notice before it appears.
- [ ] Publish a normal verified release; ensure it appears chronologically.
- [ ] Confirm no draft/prerelease or unlabeled issue appears.
- [ ] Confirm expired/API-rate-limited feed is shown as empty; optional monitoring alert.
- [ ] Confirm deployed `/blog` navigation and responsive layout.
- [ ] Do not mark a release ready until the existing 13 acceptance gates are verified.

## Security

No `GITHUB_TOKEN` is exposed to visitors. The feed uses public GitHub API responses on the server with cache revalidation; React escapes issue titles. Links must use `https://github.com/beezelbutt94/App/...` exactly.
