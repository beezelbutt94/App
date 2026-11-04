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

/** Fallback only. The live value comes from the published APK manifest, so a new APK reaches the app by itself. */
export const LATEST = { code: 14, name: "1.4.0" };
const DEFAULT_DOWNLOAD_URL = "https://koshiyam.app/download/koshiyam.apk";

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

/** The manifest written next to the website APK by .github/scripts/apk-publication.py. */
export const MANIFEST_URL = "https://koshiyam.app/download/koshiyam.json";

interface Manifest { versionCode: number; versionName: string }
let cached: { at: number; manifest: Manifest | null } | null = null;
const CACHE_MS = 5 * 60_000;

/** Reads the published manifest (cached 5 min); null when it is unreachable or malformed. */
export async function publishedManifest(
  fetchImpl: typeof fetch = fetch, url = MANIFEST_URL, now = Date.now(),
): Promise<Manifest | null> {
  if (cached && now - cached.at < CACHE_MS) return cached.manifest;
  let manifest: Manifest | null = null;
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(2500), headers: { accept: "application/json" } });
    if (res.ok) {
      const body = (await res.json()) as Partial<Manifest> & { package?: string };
      if (body.package === "bg.koshiyam.app" && Number.isInteger(body.versionCode) && (body.versionCode as number) > 0
        && typeof body.versionName === "string" && body.versionName.trim()) {
        manifest = { versionCode: body.versionCode as number, versionName: body.versionName.trim() };
      }
    }
  } catch { /* fall back to the configured version */ }
  cached = { at: now, manifest };
  return manifest;
}

export function resetManifestCache(): void { cached = null; }

/**
 * The policy the app sees: the newest of the published APK, LATEST_APP_VERSION_CODE and the built-in fallback.
 * Publishing a new APK therefore updates every installed app without touching the API.
 */
export async function currentVersionPolicy(
  env: Record<string, string | undefined> = process.env, fetchImpl: typeof fetch = fetch,
): Promise<VersionPolicy> {
  const base = versionPolicy(env);
  const manifest = await publishedManifest(fetchImpl);
  if (!manifest || manifest.versionCode <= base.latest_version_code) return base;
  return { ...base, latest_version_code: manifest.versionCode, latest_version_name: manifest.versionName };
}
