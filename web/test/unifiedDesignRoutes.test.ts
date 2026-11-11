import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("KoShiYam unified public UX", () => {
  it("provides an accessible help page instead of only a landing fragment", () => {
    const help = source("app/(bg)/help/page.tsx");
    expect(help).toContain("<SiteShell lang=\"bg\">");
    expect(help).toContain("aria");
    expect(help).toContain("алерген");
    expect(help).toContain("парола");
    expect(source("components/SiteShell.tsx")).toContain('href="/help"');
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
  });
});
