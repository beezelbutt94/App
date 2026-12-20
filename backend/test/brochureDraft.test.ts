import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { brochureDraft } from "../src/board/brochureDraft.js";
import { evidenceLabel } from "../src/brochure-sources.js";

// Recorded published issue metadata. No network or provider calls.
const today = "2026-12-20";
const source = {
  kind: "brochure",
  status: "published",
  source_label: "Kaufland (официален сайт)",
  source_url: "https://leaflets.kaufland.com/bg-BG/BG_bg_Magazine4_1000_BG51-OC4/ar/1000",
  valid_from: "2026-12-15",
  valid_to: "2027-01-03",
  description: evidenceLabel("2026-12-15", "2027-01-03"),
};
describe("board brochure drafts", () => {
  it("uses the verified issue and a deterministic primary key", () => {
    const draft = brochureDraft(source, today)!;
    expect(draft.id).toBe("e1e4d5c0-0c3a-8df4-85c7-6b26bfb1de8e");
    expect(draft.status).toBe("pending");
    expect(draft.sources.map(s => s.url)).toEqual(["https://koshiyam.app/broshuri", source.source_url]);
    expect(draft.body).toContain("алергени");
    expect(draft.title).toContain("03.01.2027");
    expect(brochureDraft({ ...source, source_url: source.source_url + "?utm_source=retry" }, today)).toEqual(draft);
  });

  it.each([
    { kind: "video" }, { status: "archived" }, { description: "[TBD]" },
    { description: "Лекува заболявания" }, { source_label: "sample@example.com" },
    { valid_to: "2027-02-31" }, { source_url: "https://www.kaufland.bg/broshuri.html" },
    { source_url: source.source_url + "?price=0" },
  ])("rejects ineligible inputs", change => {
    expect(brochureDraft({ ...source, ...change }, today)).toBeNull();
  });

  it("ignores third-party copy and excludes expired and future editions", () => {
    expect(brochureDraft({ ...source, title: "Лекува [DATE] €95" }, today)).toEqual(brochureDraft(source, today));
    expect(brochureDraft(source, "2026-12-14")).toBeNull();
    expect(brochureDraft(source, "2027-01-04")).toBeNull();
  });

  it("keeps batch discovery scripts outside the admin write path", () => {
    for (const script of ["blog", "brochures"]) {
      const file = readFileSync(new URL("../scripts/" + script + "/run.ts", import.meta.url), "utf8");
      expect(file).not.toMatch(/createClient|SUPABASE_SERVICE_ROLE_KEY|\.(?:insert|upsert|update|delete)\(/);
      expect(file).toContain("--dry-run");
    }
  });
});
