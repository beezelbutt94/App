import { describe, expect, it, vi } from "vitest";

vi.mock("../src/env.js", () => ({ env: () => ({ APP_DEEP_LINK: "koshiyam://billing", WEB_APP_URL: "https://koshiyam.app/" }) }));
import { GET } from "../api/billing/return.js";

const visit = (query: string) => GET(new Request(`https://api.example.com/api/billing/return?${query}`));

describe("returning from Stripe", () => {
  it("hands control back to the Android app by default", async () => {
    const response = visit("status=success&session_id=cs_test");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("koshiyam://billing?status=success");
    expect(html).not.toMatch(/Payment successful|Плащането е успешно|<script|cs_test/i);
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("sends a session started on the website back to its account page", () => {
    for (const status of ["success", "cancelled", "portal"]) {
      const response = visit(`status=${status}&client=web&session_id=private-id&customer=other`);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(`https://koshiyam.app/app/account?billing=${status}`);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("never puts request text into the redirect", () => {
    const response = visit("status=https://evil.example/%0d%0aSet-Cookie:x&client=web");
    expect(response.headers.get("location")).toBe("https://koshiyam.app/app/account?billing=cancelled");
    expect(visit("status=success&client=https://evil.example").status).toBe(200);
  });
});
