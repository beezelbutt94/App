import { describe, expect, it } from "vitest";
import { LATEST, currentVersionPolicy, resetManifestCache, versionPolicy } from "../src/version.js";

describe("versionPolicy", () => {
  it("defaults to no forced update and the bundled latest version", () => {
    const p = versionPolicy({});
    expect(p.min_version_code).toBe(1);
    expect(p.latest_version_code).toBe(LATEST.code);
    expect(p.latest_version_name).toBe(LATEST.name);
    expect(p.download_url).toBe("https://koshiyam.app/download/koshiyam.apk");
  });

  it("takes the minimum from the environment but never above the latest build", () => {
    expect(versionPolicy({ MIN_APP_VERSION_CODE: "2" }).min_version_code).toBe(2);
    expect(versionPolicy({ MIN_APP_VERSION_CODE: "99" }).min_version_code).toBe(LATEST.code);
    expect(versionPolicy({ MIN_APP_VERSION_CODE: "nope" }).min_version_code).toBe(1);
    expect(versionPolicy({ APP_DOWNLOAD_URL: " https://play.google.com/store/apps/details?id=bg.koshiyam.app " }).download_url)
      .toBe("https://play.google.com/store/apps/details?id=bg.koshiyam.app");
  });
});

describe("currentVersionPolicy", () => {
  const manifest = (body: unknown, ok = true) =>
    (async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as unknown as typeof fetch;

  it("advertises a newer published APK without an API change", async () => {
    resetManifestCache();
    const p = await currentVersionPolicy({}, manifest({ package: "bg.koshiyam.app", versionCode: 100214, versionName: "1.4.0+214" }));
    expect(p.latest_version_code).toBe(100214);
    expect(p.latest_version_name).toBe("1.4.0+214");
  });

  it("falls back when the manifest is missing, malformed or older", async () => {
    resetManifestCache();
    expect((await currentVersionPolicy({}, manifest({}, false))).latest_version_code).toBe(LATEST.code);
    resetManifestCache();
    expect((await currentVersionPolicy({}, manifest({ package: "evil.app", versionCode: 999, versionName: "x" }))).latest_version_code).toBe(LATEST.code);
    resetManifestCache();
    expect((await currentVersionPolicy({}, manifest({ package: "bg.koshiyam.app", versionCode: 3, versionName: "0.3" }))).latest_version_code).toBe(LATEST.code);
    resetManifestCache();
    const failing = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect((await currentVersionPolicy({}, failing)).latest_version_code).toBe(LATEST.code);
  });
});
