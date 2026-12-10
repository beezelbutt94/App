/** Server-only QA gate. Never enable device copies on production by setting the flag alone. */
export function offlineWalletEnabled() {
  return process.env.KOSHIYAM_OFFLINE_WALLET === "1" &&
    (process.env.VERCEL_ENV === "preview" ||
     (!process.env.VERCEL_ENV && process.env.NODE_ENV === "development"));
}
