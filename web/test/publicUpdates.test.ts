import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeMaintenance, normalizeRelease, safeGithubLink, sortNewestFirst } from "../lib/publicUpdates";

describe("public updates normalization", () => {
  it("never grants official publication through a public issue template", () => {
    const template = readFileSync(new URL("../../.github/ISSUE_TEMPLATE/maintenance-announcement.md", import.meta.url), "utf8");
    const frontmatter = template.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    expect(frontmatter).not.toBeNull();
    const labels = frontmatter?.[1].match(/^labels:\s*(.*)$/m)?.[1] ?? "";
    expect(labels).not.toContain("maintenance-announcement");
  });
  it("publishes only actual, non-draft and non-prerelease GitHub releases", () => {
    expect(normalizeRelease({ draft:false, prerelease:false, name:"v1.5", tag_name:"v1.5", published_at:"2026-11-05T10:00:00Z", body:"Small safe release", html_url:"https://github.com/beezelbutt94/App/releases/tag/v1.5" })?.type).toBe("release");
    expect(normalizeRelease({ draft:true, prerelease:false, name:"DRAFT", tag_name:"v0", published_at:"2026-11-05T10:00:00Z" })).toBeNull();
    expect(normalizeRelease({ draft:false, prerelease:true, name:"PRE", tag_name:"v0", published_at:"2026-11-05T10:00:00Z" })).toBeNull();
  });
  it("publishes only labeled maintenance issues with an explicit valid window", () => {
    const base={ number:14, title:"Планирана поддръжка", state:"open", created_at:"2026-11-05T10:00:00Z", html_url:"https://github.com/beezelbutt94/App/issues/14", user:{login:"beezelbutt94"} };
    expect(normalizeMaintenance({ ...base, labels:[{name:"maintenance-announcement"}], body:"START: 2026-11-12T22:00:00+02:00\nEND: 2026-11-12T23:00:00+02:00" })?.type).toBe("maintenance");
    expect(normalizeMaintenance({ ...base, user:{login:"ordinary-reporter"}, labels:[{name:"maintenance-announcement"}], body:"START: 2026-11-12T22:00:00+02:00\nEND: 2026-11-12T23:00:00+02:00" })).toBeNull();
    expect(normalizeMaintenance({ ...base, user:{login:"ordinary-reporter"}, author_association:"OWNER", labels:[{name:"maintenance-announcement"}], body:"START: 2026-11-12T22:00:00+02:00\nEND: 2026-11-12T23:00:00+02:00" })).toBeNull();
    expect(normalizeMaintenance({ ...base, labels:[], body:"START: 2026-11-12T22:00:00+02:00\nEND: 2026-11-12T23:00:00+02:00" })).toBeNull();
    expect(normalizeMaintenance({ ...base, labels:[{name:"maintenance-announcement"}], body:"No scheduled dates" })).toBeNull();
    expect(normalizeMaintenance({ ...base, labels:[{name:"maintenance-announcement"}], body:"START: 2026-11-12T23:00:00+02:00\nEND: 2026-11-12T22:00:00+02:00" })).toBeNull();
  });
  it("blocks untrusted external URLs from becoming official update links", () => {
    expect(safeGithubLink("https://fake.example.com/redirect")).toBeNull();
    expect(safeGithubLink("https://github.com.evil.example/")).toBeNull();
    expect(safeGithubLink("https://github.com/beezelbutt94/App/issues/14")).toBeTruthy();
  });
  it("returns a chronological update history", () => {
    const a=normalizeRelease({draft:false,prerelease:false,tag_name:"v1",name:"v1",body:"",published_at:"2026-11-01T10:00:00Z",html_url:"https://github.com/beezelbutt94/App/releases/tag/v1"});
    const b=normalizeRelease({draft:false,prerelease:false,tag_name:"v2",name:"v2",body:"",published_at:"2026-11-05T10:00:00Z",html_url:"https://github.com/beezelbutt94/App/releases/tag/v2"});
    expect(sortNewestFirst([a!,b!])[0].title).toBe("v2");
  });
});
