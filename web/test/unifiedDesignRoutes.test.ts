import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("KoShiYam unified public UX", () => {
  it("provides an accessible help page instead of only a landing fragment", () => {
    // The page wraps the shared HelpPage component (bg and en) in the public shell.
    expect(source("app/(bg)/help/page.tsx")).toContain('<SiteShell lang="bg"');
    const help = source("components/HelpPage.tsx");
    expect(help).toContain("aria");
    expect(help).toContain("Алергии");
    expect(help).toContain("парола");
    expect(source("components/SiteShell.tsx")).toContain('"/help"');
  });

  it("renders live moderated community posts in the unified content shell", () => {
    const forum = source("app/(bg)/forum/page.tsx");
    expect(forum).toContain('db.from("forum_posts")');
    expect(forum).toContain('status", "published"');
    expect(forum).toContain("ks-app-page");
    expect(forum).toContain("createForumPost");
  });

  it("renders approved, source-attributed media in the unified content shell", () => {
    const media = source("app/(bg)/media/page.tsx");
    expect(media).toContain('db.from("media_library")');
    expect(media).toContain('status","published"');
    expect(media).toContain("ks-app-page");
    expect(media).toContain('rel="noopener noreferrer"');
    // Videos only: brochures left the site with the recipe-only change.
    expect(media).toContain('.eq("kind","video")');
    expect(media).not.toMatch(/рошур|цените|valid_from|valid_to/);
  });
});
