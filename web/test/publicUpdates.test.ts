import { describe, expect, it } from "vitest";
import { classifyAnnouncement, sortAnnouncements, type PublicAnnouncement } from "../lib/publicUpdates";

const notice = (id: string, kind: PublicAnnouncement["kind"], when: string): PublicAnnouncement => ({
  id, kind, title: id, body: "Потвърдена промяна", source_url: "https://github.com/beezelbutt94/App",
  published_at: when, maintenance_starts_at: null, maintenance_ends_at: null,
});

describe("KoShiYam public updates feed", () => {
  it("sorts newest first without inventing missing announcements", () => {
    expect(sortAnnouncements([notice("old","release","2026-11-01T00:00:00Z"), notice("new","improvement","2026-11-05T00:00:00Z")])
      .map(x=>x.id)).toEqual(["new","old"]);
    expect(sortAnnouncements([])).toEqual([]);
  });

  it("keeps maintenance in its own section; do not infer a maintenance window", () => {
    expect(classifyAnnouncement(notice("a","release","2026-11-05T00:00:00Z"))).toBe("changes");
    expect(classifyAnnouncement(notice("b","maintenance","2026-11-05T00:00:00Z"))).toBe("maintenance");
  });
});
