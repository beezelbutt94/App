import { afterEach, expect, it, vi } from "vitest";
import { recordUsage, reportError } from "../src/observability.js";

const insert = vi.hoisted(() => vi.fn());
vi.mock("../src/supabase.js", () => ({ db: () => ({ from: () => ({ insert }) }) }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("reports Supabase insert errors even when the SDK resolved its promise", async () => {
  vi.stubEnv("SENTRY_DSN", "");
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  insert.mockResolvedValue({ error: { message: "write denied" } });
  await reportError(new Error("incident"));
  await recordUsage({ agent: "blog" }, "unknown", { input_tokens: 10 }, null);
  expect(log).toHaveBeenCalledWith("could not record error", "write denied");
  expect(log).toHaveBeenCalledWith("could not record AI usage", "write denied");
});
