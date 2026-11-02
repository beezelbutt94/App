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
4. One commit replaces the APK, its public JSON provenance, and the website version/hash.
   A normal PR is opened. There is no direct push to main, auto-merge, or Vercel promotion.
5. Review CI and preview, then merge normally. A commit containing only those three generated
   files does not start another publication. A newer source commit supersedes a running build;
   inspect the source SHA before merging any publication PR that has since become stale.

Missing credentials or any verification failure stops before publication. PR runs never receive
the signing credentials. The legacy metadata records the commit that introduced the old APK;
that historical binary was not rebuilt or given new provenance by this change.

## Verify delivery after merge

Set `ANDROID_BUILD_TOOLS` to installed Android SDK Build Tools 35.0.0, with Java 17 on PATH:

```sh
python3 .github/scripts/apk-publication.py check
python3 .github/scripts/apk-publication.py live --base-url https://koshiyam-web.vercel.app
python3 .github/scripts/apk-publication.py live --base-url https://admin.viraltrending.online
python3 .github/scripts/apk-publication.py live --base-url https://viraltrending.online
```

The live check refuses redirects, HTML/login pages, incorrect MIME/disposition, wrong length,
and wrong SHA-256. The download link uses the APK hash for cache invalidation. The matching
`/download/koshiyam.json` records the source SHA, Actions run, version, size, and signing identity.
Confirm Vercel production aliases actually point to the merged commit before calling it live.
Domain/DNS/parking problems require domain configuration and cannot be repaired by copying an APK.

Before publishing to Google Play, separately verify Play signing and OAuth configuration; this
pipeline preserves the signing identity of the existing sideloaded website APK only.
