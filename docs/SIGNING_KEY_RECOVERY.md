# Recover the original KoShiYam signing key

Release remains HOLD. Do not generate an unrelated replacement or substitute an Android Debug key.
The currently installed website APK must be updated with the original signing identity.

## Update 3 November 2026: key located

The original keystore was found in the original build session's private workspace (the session linked below)
and its certificate matches the pinned identity exactly:

```text
Alias: koshiyam-test
Certificate SHA-256: a225c1c84a872886c0bff5a9d95343768651ffd330fa4b22e589841b88f45119
Subject: CN=KoShiYam test build, O=Peshets Ltd, C=BG, valid until 24 Oct 2036
```

It was handed to the owner privately (keystore, base64 form and passwords; never in the repository or chat
text). Remaining owner steps for R02: keep an encrypted backup with a named custodian, then add
`KOSHIYAM_KEYSTORE_BASE64`, `KOSHIYAM_KEYSTORE_PASSWORD`, `KOSHIYAM_KEY_ALIAS` (`koshiyam-test`) and
`KOSHIYAM_KEY_PASSWORD` to the protected `android-release` environment. Then run the signed publisher and
verify the upgrade over the served 1.3.9 APK.

## Findings so far

- The signed publisher failed with `Missing KEYSTORE_BASE64`, corresponding to the configured secret
  `KOSHIYAM_KEYSTORE_BASE64`. Other signing prerequisites are not yet verified.
- No candidate keystore was located in the accessible local Documents, Downloads, Desktop and existing
  checked OneDrive/Android paths. The search covered `.jks`, `.keystore`, `.p12`, `.pfx` and signing-related
  ZIP names; inaccessible directories and external/cloud backups are not proven empty.
- The repository has signing configuration and example `upload.jks` paths, not an identified key file.
  An example path is not evidence that `upload.jks` exists. Previous project notes also say the original
  private signing key was unavailable in that workspace.
- The commit that introduced the served APK records the original builder session:
  [Claude build session](https://claude.ai/code/session_01MqxUmdPvBXNL9phCTbiZRz), referenced by
  [commit 60b908eb](https://github.com/beezelbutt94/App/commit/60b908ebd0f63db0882b87949886ddd00e974a6b).
  Its availability and remaining filesystem must be checked; a history link does not prove a key survived.

## Recovery order

1. Open the original build session/account and inspect its retained project workspace, downloadable
   artifacts and signing instructions for `.jks`/`.keystore`/PKCS#12 files. Check the Android signing
   configuration for the *path* of `KOSHIYAM_KEYSTORE`; do not paste `secrets.properties` or passwords.
2. Check the original build machine or cloud workspace and its encrypted backups/password manager,
   project ZIP exports, release handoff and any secure CI credential backup. Search for KoShiYam,
   `upload.jks`, `release.jks` and signing-key backup names. Do not assume a generic debug keystore matches.
3. For any candidate, locally inspect its public certificate using Java `keytool` with a password prompt
   or a protected password source. Do not place a password in a command argument or chat. Match:

   ```text
   Package: bg.koshiyam.app
   Certificate SHA-256: a225c1c84a872886c0bff5a9d95343768651ffd330fa4b22e589841b88f45119
   Certificate SHA-1: 591bdd64199a12a8aa02f967c07587b83120990d
   Certificate subject: CN=KoShiYam test build, O=Peshets Ltd, C=BG
   ```

4. If it matches, retain an encrypted backup with a named custodian. Configure the original keystore,
   alias and passwords directly in GitHub's protected `android-release` environment as described in
   [APK_PUBLICATION.md](APK_PUBLICATION.md). Test the resulting signed build and upgrade; do not mark
   acceptance complete merely because the key was found.
5. If every recovery route fails, explicitly record loss of the signing identity and stop in-place
   publication. A new identity/distribution and existing-user migration is a separate reviewed decision
   with installation/data consequences; it is not a transparent update. No such migration is authorized
   or implemented by this checklist.

The APK contains the public certificate, not the private signing key. Play upload-key reset is a
different process and cannot be assumed to recover a self-managed sideloaded signing key. See
[Android signing-key guidance](https://developer.android.com/studio/publish/app-signing).
