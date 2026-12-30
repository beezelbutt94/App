import { describe, expect, it } from "vitest";
import { filterPublishedArticles, releaseDays, verifiedReleaseNotes, type Article, type ReleaseNote } from "../lib/editorial";

const articles: Article[] = [
  {slug:"draft",title:"Скрита статия",category:"Планиране",summary:"",body:"",publishedAt:"",status:"draft",sources:[]},
  {slug:"approved",title:"Планиране на менюто",category:"Планиране",summary:"",body:"",publishedAt:"2026-11-01",status:"published",sources:["https://example.org/source"]},
];
describe("editorial publication gates",()=>{
 it("never exposes draft content as published",()=>{
   expect(filterPublishedArticles(articles).map(a=>a.slug)).toEqual(["approved"]);
 });
 it("filters by category and search without exposing drafts",()=>{
   expect(filterPublishedArticles(articles,{category:"Планиране",query:"менюто"}).map(a=>a.slug)).toEqual(["approved"]);
   expect(filterPublishedArticles(articles,{query:"скрита"})).toEqual([]);
 });
});

// Shaped like what happened on 22 December 2026: pull request #338 changed only the service. Its merge commit went live
// on the service at 00:08 UTC, and the website build for the same commit was cancelled.
const NOW = Date.parse("2026-12-30T10:00:00Z");
const MERGE = "3255bb40c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6";
const record = (over: Partial<ReleaseNote>): ReleaseNote => ({
  id: "api-338", title: "Рибните пюрета вече не се предлагат като моркови или паста", kind: "fix", status: "deployed",
  description: "Засяга само услугата, която избира продуктите за списъка.",
  channel: "api", version: MERGE, liveUrl: "https://api.koshiyam.app", deployedAt: "2026-12-22T00:08:00Z",
  evidenceUrl: "https://vercel.com/example-team/koshiyam-api/dpl-338", ...over,
});
const api338 = record({});
const webBuildCancelled = record({ id: "web-338", channel: "web", liveUrl: "https://koshiyam.app", deployedAt: "2026-12-22T00:07:10Z",
  evidenceUrl: `https://github.com/example/app/commit/${MERGE}` });

describe("a release is shown only with evidence that it went live", () => {
  it("shows a deployment of the service as a release of the service only", () => {
    expect(verifiedReleaseNotes([webBuildCancelled, api338], NOW).map((r) => [r.id, r.channel])).toEqual([["api-338", "api"]]);
  });
  it("shows an Android release under its version name", () => {
    const android = record({ id: "android-1.4.0", channel: "android", version: "1.4.0", liveUrl: "https://koshiyam.app/download",
      evidenceUrl: "https://api.koshiyam.app/api/version" });
    expect(verifiedReleaseNotes([android], NOW).map((r) => r.version)).toEqual(["1.4.0"]);
  });
  it.each<[string, Partial<ReleaseNote>]>([
    ["is only planned", { status: "planned" }],
    ["names no channel", { channel: undefined }],
    ["names a channel that does not exist", { channel: "ios" as ReleaseNote["channel"] }],
    ["was built for the website but its build was cancelled, so only a commit link exists", { ...webBuildCancelled }],
    ["is a ready preview that was never promoted", { channel: "web", liveUrl: "https://koshiyam-web-git-example-branch.vercel.app" }],
    ["points at the website for a release of the service", { liveUrl: "https://koshiyam.app" }],
    ["offers only a GitHub release as evidence", { channel: "android", version: "1.4.0", liveUrl: "https://koshiyam.app/download", evidenceUrl: "https://github.com/example/app/releases/tag/v1.4.0" }],
    ["offers only a CI run as evidence", { evidenceUrl: "https://github.com/example/app/actions/runs/51158111720" }],
    ["offers only a pull request as evidence", { evidenceUrl: "https://github.com/example/app/pull/338" }],
    ["offers no evidence", { evidenceUrl: "" }],
    ["offers evidence over an insecure link", { evidenceUrl: "http://vercel.com/example-team/koshiyam-api/dpl-338" }],
    ["names a branch instead of the commit that is live", { version: "main" }],
    ["gives an Android version name for the website", { channel: "web", liveUrl: "https://koshiyam.app", version: "1.4.0" }],
    ["has no deployment time", { deployedAt: "" }],
    ["is dated in the future", { deployedAt: "2026-12-31T09:00:00Z" }],
  ])("does not show a note that %s", (_case, fault) => {
    expect(verifiedReleaseNotes([record(fault)], NOW)).toEqual([]);
  });
});

describe("releases are grouped by the day they went live in Sofia", () => {
  it("puts a release from late evening UTC under the next Sofia day, newest first", () => {
    const lateEvening = record({ id: "web-late", channel: "web", liveUrl: "https://koshiyam.app", version: "afe9c18", deployedAt: "2026-12-21T22:30:00Z" });
    const earlier = record({ id: "api-earlier", version: "79a1125", deployedAt: "2026-12-14T10:00:00Z" });
    const days = releaseDays([earlier, lateEvening, api338], NOW);
    expect(days.map((d) => [d.key, d.notes.map((r) => r.id)])).toEqual([["2026-12-22", ["api-338", "web-late"]], ["2026-12-14", ["api-earlier"]]]);
    expect(days[0].label).toMatch(/^22 декември 2026/);
  });
  it("leaves out every note without evidence", () => {
    expect(releaseDays([record({ status: "planned" }), webBuildCancelled], NOW)).toEqual([]);
  });
});
