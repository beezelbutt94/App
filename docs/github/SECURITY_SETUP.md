# Dependency fixes and main-branch protection

## 2 November 2026 dependency remediation

The two reported advisories affect transitive packages under
`@sentry/node -> @sentry/bundler-plugins`:

- [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4): glob cancellation bypass.
- [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249): minimatch globparts amplification.

A scoped npm override selects `glob@14.0.3` for Sentry's bundler plugin, resolving
`minimatch@11.0.3`. Sentry 11.10.0 still requests the affected glob major, so upgrading
Sentry alone does not resolve the alerts. Both replacements support Node 20 and 22.
The override and lockfile must stay together until upstream selects patched packages.

Clean install and npm audits report zero vulnerabilities in backend and web. CI audits
both npm projects at moderate severity alongside their existing checks. The GitHub
Dependabot alert API is inaccessible to this integration (403), so dashboard closure
must be verified after GitHub scans the merged default-branch lockfile. Alerts were
not dismissed or suppressed.

## Protection status: not enabled

GitHub denied access to existing branch protection and denied ruleset creation with
`Resource not accessible by integration`. Listing rulesets also explicitly returned:
`Upgrade to GitHub Pro or make this repository public to enable this feature.`

The repository remains private. No subscription or repository visibility was changed.
An owner must enable a plan supporting private-repository rulesets and use an account
or integration with repository Administration write access.

The ready-to-apply payload is `docs/github/main-ruleset.json`. It targets only `main`:

- Pull requests required; all review conversations must be resolved.
- Backend, web, scrapers, database, Android and secrets checks required, with an up-to-date branch.
- No force pushes or branch deletion; no configured bypass actors.
- No mandatory approving reviewer, since a sole owner cannot approve their own PR. If a second
  maintainer is added, raise `required_approving_review_count` to 1.

After the plan and permission requirements are met, first inspect existing rulesets to
avoid duplicates, then apply from the repository root:

```bash
gh api repos/beezelbutt94/App/rulesets
gh api --method POST repos/beezelbutt94/App/rulesets --input docs/github/main-ruleset.json
gh api repos/beezelbutt94/App/rules/branches/main
```

Verify the returned effective rules rather than assuming a successful request means
enforcement is active. This payload is prepared configuration, not evidence of protection.
