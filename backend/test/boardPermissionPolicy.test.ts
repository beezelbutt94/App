import { describe, it, expect } from "vitest";
import { boardCapabilityFor } from "../src/board/permissions.js";

describe("expert board staff permissions", () => {
  it("requires financial-read privileges for sensitive operational metrics", () => {
    expect(boardCapabilityFor(null)).toBe("billing.read");
    expect(boardCapabilityFor("analyse_operations")).toBe("billing.read");
  });
  it("does not let read-only or moderator roles publish, review or launch paid agents", () => {
    expect(boardCapabilityFor("review_draft")).toBe("recipes.review");
    expect(boardCapabilityFor("draft_trend")).toBe("scrapers.manage");
    expect(boardCapabilityFor("unrecognized_action")).toBe("staff.manage");
  });
});
