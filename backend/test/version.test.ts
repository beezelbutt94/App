import { describe, expect, it } from "vitest";
import { LATEST, versionPolicy } from "../src/version.js";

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
