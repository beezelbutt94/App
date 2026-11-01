/**
 * Forced updates. Old apps can break when the schema or the billing flow changes, so the app asks
 * GET /api/version at launch and shows a blocking "update" screen below `min_version_code`.
 * Raise MIN_APP_VERSION_CODE in Vercel (no redeploy of the app needed) when a breaking change ships.
 */
export interface VersionPolicy {
  min_version_code: number;
  latest_version_code: number;
  latest_version_name: string;
  download_url: string;
}

export const LATEST = { code: 13, name: "1.3.9" }; // bump with android/app/build.gradle.kts and web/components/Landing.tsx
const DEFAULT_DOWNLOAD_URL = "https://koshiyam-web.vercel.app/download/koshiyam.apk";

const positiveInt = (raw: string | undefined, fallback: number): number => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export function versionPolicy(env: Record<string, string | undefined> = process.env): VersionPolicy {
  const latest = Math.max(positiveInt(env.LATEST_APP_VERSION_CODE, LATEST.code), 1);
  return {
    // Never above the newest build, or every user would be locked out.
    min_version_code: Math.min(positiveInt(env.MIN_APP_VERSION_CODE, 1), latest),
    latest_version_code: latest,
    latest_version_name: env.LATEST_APP_VERSION_NAME?.trim() || LATEST.name,
    download_url: env.APP_DOWNLOAD_URL?.trim() || DEFAULT_DOWNLOAD_URL,
  };
}
