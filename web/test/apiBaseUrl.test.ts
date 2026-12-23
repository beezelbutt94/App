import { afterEach, describe, expect, it, vi } from "vitest";
import { apiBaseUrl } from "../lib/config";

afterEach(() => vi.unstubAllEnvs());

describe("one API origin for the user app and the founder dashboard", () => {
  it("defaults to the production API", () => {
    vi.stubEnv("API_BASE_URL", "");
    vi.stubEnv("ADMIN_API_BASE_URL", "");
    expect(apiBaseUrl()).toBe("https://api.koshiyam.app");
  });
  it("prefers API_BASE_URL and strips trailing slashes", () => {
    vi.stubEnv("API_BASE_URL", " https://api.preview.example/ ");
    vi.stubEnv("ADMIN_API_BASE_URL", "https://legacy.example");
    expect(apiBaseUrl()).toBe("https://api.preview.example");
  });
  it("still honours the legacy ADMIN_API_BASE_URL name", () => {
    vi.stubEnv("API_BASE_URL", "");
    vi.stubEnv("ADMIN_API_BASE_URL", "https://api.staging.example//");
    expect(apiBaseUrl()).toBe("https://api.staging.example");
  });
});
