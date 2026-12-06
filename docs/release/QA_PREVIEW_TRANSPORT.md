# Branch-only Preview transport trial

The QA web and API are separate projects. Vercel allows same-project OIDC by default. For cross-project use, the protected API must already trust requests from the web Preview. This trial changes no trust settings. Keep Deployment Protection on throughout. A denied request is an external blocker. Do not create sharing links or add a static bypass in response.

Enable `KOSHIYAM_QA_OIDC=1` on the web Preview of `fix/backend-npm-script-approval` only. Both API settings must use that branch's pinned API. The web build and runtime must point to the QA Supabase project. Redeploy that Preview. Do not set this flag on production or other branches.

On the protected web Preview, GET `/app/api/qa-status`. It checks only the pinned API's public health route. It forwards no browser credentials, parameters or personal data. A reachable result means the library health response matched the expected shape. It does not verify user authorization, data freshness or a specific backend revision. Record both deployment revisions separately. If Vercel denies the caller, authentication tests remain blocked.

Only a matching web Preview runtime identity may be attached to a request. The server reads the per-request context used by the installed backend OIDC SDK, avoiding CLI, file and build-token fallbacks. If the runtime interface changes, the call fails closed. Decoding the token here limits what is sent. Vercel verifies the token and enforces trust, and the application independently verifies the signed-in user's access. Do not record headers or tokens in logs, traces or screenshots.

To revert the trial, unset the web Preview flag and redeploy the same branch. Verify the probe returns 404. No database change is required.

References

- [Vercel deployment trust](https://vercel.com/changelog/trusted-sources-for-deployment-protection)
- [Runtime OIDC credentials](https://vercel.com/docs/oidc/reference)
