import { describe, expect, it } from "vitest";
import { formatMaintenanceDateTime } from "../lib/blogTime";

describe("maintenance window timestamps", () => {
  it("shows distinct local hours for outages on the same day in Europe/Sofia", () => {
    const start = formatMaintenanceDateTime("2026-11-06T10:00:00Z");
    const end = formatMaintenanceDateTime("2026-11-06T12:00:00Z");
    expect(start).toContain("12:00");
    expect(end).toContain("14:00");
    expect(start).not.toBe(end);
  });
  it("does not render 'Invalid Date' for corrupted upstream timestamps", () => {
    expect(formatMaintenanceDateTime("garbage")).toBe("Непотвърден час");
  });
});
