import { expect, it, vi } from "vitest";

vi.mock("../src/observability.js", () => ({ reportError: vi.fn() }));
vi.mock("../src/supabase.js", () => ({
  requireUser: async () => ({ id: "user-1" }),
}));
import { POST } from "../api/billing/checkout.js";

it("rejects checkout from older clients even with purchase consent", async () => {
  const response = await POST(new Request("https://api.example.com/api/billing/checkout", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ plan: "monthly", locale: "en", immediate_start_consent: true }),
  }));
  expect(response.status).toBe(410);
  expect(await response.text()).toContain("checkout_disabled");
});
