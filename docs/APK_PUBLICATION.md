# Signed website APK publication

The website download is a separate artifact from CI's debug APK. Never copy the debug artifact
to the website: its Android Debug certificate cannot update existing website installations.

## Configure once

Create the GitHub Actions environment `android-release`, restricted to `main`, with a required
reviewer for signing. Put the following secrets in that environment using GitHub's settings UI:

- `KOSHIYAM_KEYSTORE_BASE64`: base64 of the **existing** website signing keystore.
- `KOSHIYAM_KEYSTORE_PASSWORD`, `KOSHIYAM_KEY_ALIAS`, `KOSHIYAM_KEY_PASSWORD`.
- `APK_PUBLISH_TOKEN`: a dedicated, expiring fine-grained token for this repository only,
  with Contents and Pull requests read/write (or replace with a GitHub App installation token).
  A separate token lets the resulting PR trigger CI and Git integrations normally.
- Environment variable `GOOGLE_WEB_CLIENT_ID`: the KoShiYam OAuth Web client ID configured in
  Supabase, also registered for Android with the website signing certificate. This value is public.

Do not paste credentials into issues, PRs, chat, logs, or committed files. Do not generate a new
keystore as a workaround. The expected website certificate SHA-256 is
`a225c1c84a872886c0bff5a9d95343768651ffd330fa4b22e589841b88f45119`
(SHA-1 `591bdd64199a12a8aa02f967c07587b83120990d`). The certificate's subject is
`CN=KoShiYam test build, O=Peshets Ltd, C=BG`; this is the existing distribution identity,
not proof of a Play production-signing configuration. If that private key is unavailable,
automatic in-place updates are blocked. Keep the existing download until a migration is agreed.

## What a successful main build does

1. All CI jobs, including signed static APK validation, must pass.
2. For the latest `main` commit only, the protected signing job builds a release APK with an
   isolated Gradle directory (no PR caches). Release versionCode is `100000 + CI run_number`;
   versionName gets `+run_number.sourceSHA`. Reruns reuse the same code and branch.
3. Android's `apksigner verify` must succeed, with the pinned certificate, package
   `bg.koshiyam.app`, no debug/test flags, a strictly higher versionCode, and compatible SDKs.
4. One commit prepares the APK, its public JSON provenance, and the website version/hash
   on a separate branch. A **draft release-candidate PR** is opened; this is not an approval or
   a publication. There is no direct push to main, auto-merge, or Vercel promotion.
5. For a PR changing the public APK, `apk-download` intentionally fails with `Release has not
   been approved` until `docs/release/acceptance.json` is completed for the **exact** candidate
   APK hash/source run. Do not rerun identical CI before collecting the evidence, disable this
   check, or mark untested gates as passed. The required gates are defined in
   `.github/scripts/release-acceptance.py` and require dated URLs/artifacts, named testers,
   and release-owner approval. At minimum test real install and in-place upgrade, Google sign-in,
   menus, offline shopping, privacy, security, and production delivery readiness; a successful
   Gradle compile does not prove these gates.
6. Update the acceptance record on the candidate branch after verification and owner approval.
   Re-run CI and confirm `apk-download` passes; only then mark the candidate PR ready for
   review/merge. After merging, verify production download hashes using the documented live
   checks. A commit containing only the three generated publication files must not trigger
   another publication. A newer source commit supersedes an old candidate; review source SHA
   and rebuild/retest if any application code changed.

Missing credentials or any verification failure stops before publication. PR runs never receive
the signing credentials. The legacy metadata records the commit that introduced the old APK;
that historical binary was not rebuilt or given new provenance by this change.

## Protected CircleCI candidate fallback (GitHub Actions runner outage)

The GitHub Actions publication job is still the normal release mechanism. If its runner
never starts, CircleCI can **prepare a candidate** without changing production:

1. In CircleCI, create a restricted context named `koshiyam-android-release` (this
   is **not** the GitHub Actions environment with a similar name). Limit its use to
   trusted maintainers and the main branch. Configure these context variables using
   the CircleCI UI, never via commits or PR comments:
   `KOSHIYAM_KEYSTORE_BASE64`, `KOSHIYAM_KEYSTORE_PASSWORD`,
   `KOSHIYAM_KEY_ALIAS`, `KOSHIYAM_KEY_PASSWORD`, `GOOGLE_WEB_CLIENT_ID`.
   Reuse the original installed-app signing key. Its expected certificate is above.
2. First make the `backend-contract` and `android-compile` jobs pass on `main`.
   A failed backend contract **must** block candidate preparation.
3. A maintainer explicitly approves `approve-signed-candidate` in CircleCI.
   The signing job only runs for `main` and verifies that the source commit still
   matches the live tip of `main`. It builds and tests a signed, minified release,
   verifies the installed-app signing certificate, compatible SDKs and increasing
   version code, then prepares an atomic set of files.
4. Download the resulting CircleCI artifact `signed-apk-candidate`: its
   `koshiyam.apk`, `koshiyam.json`, `download.ts`, and `SHA256SUMS` must
   remain together. It does **not** deploy to Vercel, commit to GitHub, or change
   the public download. A signed candidate is **not** acceptance to launch.
5. **Do not publish the candidate** until the repository's mandatory CI and
   release-acceptance checks are functioning and passed, the provenance/approval
   is attached to the exact APK hash, and the three generated files are reviewed
   in a normal PR. Restore GitHub Actions and the normal publication workflow
   instead of weakening any branch protection or skipping security checks.

CircleCI contexts are separate from GitHub Actions secrets. Never upload a keystore
to artifacts, logs, email, ChatGPT, or the public repository. The candidate job
deletes the temporary keystore after processing.

## Verify delivery after merge

Set `ANDROID_BUILD_TOOLS` to installed Android SDK Build Tools 35.0.0, with Java 17 on PATH:

```sh
python3 .github/scripts/apk-publication.py check
python3 .github/scripts/apk-publication.py live --base-url https://koshiyam-web.vercel.app
python3 .github/scripts/apk-publication.py live --base-url https://admin.koshiyam.app
python3 .github/scripts/apk-publication.py live --base-url https://koshiyam.app
```

The live check refuses redirects, HTML/login pages, incorrect MIME/disposition, wrong length,
and wrong SHA-256. The download link uses the APK hash for cache invalidation. The matching
`/download/koshiyam.json` records the source SHA, Actions run, version, size, and signing identity.
Confirm Vercel production aliases actually point to the merged commit before calling it live.
Domain/DNS/parking problems require domain configuration and cannot be repaired by copying an APK.

Before publishing to Google Play, separately verify Play signing and OAuth configuration; this
pipeline preserves the signing identity of the existing sideloaded website APK only.
