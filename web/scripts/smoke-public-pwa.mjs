// Anonymous HTTP tests against this CI build only. No external origins or auth.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
const port = "3517";
const origin = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p",port], {stdio:"inherit"});
const read = (path) => fetch(origin + path, {redirect:"manual", signal:AbortSignal.timeout(25000)});
try {
  let online = false;
  for (let i=0; i<60 && server.exitCode===null; i++) {
    try { await read("/robots.txt"); online = true; break; }
    catch { await wait(500); }
  }
  assert.ok(online, "Built server did not start");
  for (const path of ["/", "/en", "/download", "/en/download", "/broshuri", "/en/brochures", "/media", "/blog", "/en/blog", "/robots.txt", "/sitemap.xml", "/offline.html", "/sw.js"]) {
    const res = await read(path);
    assert.equal(res.status,200,path);
    const text = await res.text();
    if (path === "/media") assert.ok(text.includes('href="/broshuri"'),"Single brochure destination");
    if (path === "/sitemap.xml") {
      assert.ok(text.includes("koshiyam.app/en/brochures"));
      assert.doesNotMatch(text, /<loc>https:\/\/koshiyam\.app\/(?:en\/)?(?:app|terms|refund|privacy|eula)(?:\/|<)/);
    }
    if (path === "/en") assert.ok(text.includes('href="/en/app/login"'));
    if (path === "/") assert.match(res.headers.get("permissions-policy") || "", /geolocation=\(\)/);
  }
  for (const lang of ["bg", "en"]) {
    for (const doc of ["terms", "privacy", "refund", "eula"]) {
      const path = (lang === "bg" ? "/" : "/en/") + doc;
      const res = await read(path);
      assert.equal(res.status, 200, path);
      const html = await res.text();
      assert.match(html, /noindex/i, path);
      assert.ok(html.includes('data-legal-id="' + lang + '-' + doc + '"'), path);
      assert.ok(html.includes('data-legal-status="draft"'), path);
      assert.doesNotMatch(html, /template prepared|шаблон, изготвен|\[(?:PHONE|ТЕЛЕФОН|DATE OF LAUNCH|ДАТА НА СТАРТИРАНЕ|SUPPORT E-MAIL|PRIVACY E-MAIL|ИМЕЙЛ ЗА )/i, path);
    }
  }
  assert.equal((await read("/blog%5C")).status,404);
  for (const path of ["/app/login","/en/app/login","/app/api/generate"]) {
    const blocked = await read(path);
    assert.equal(blocked.status,503,"Unbound Preview must block " + path);
    assert.match(blocked.headers.get("cache-control") || "",/no-store/);
  }
  console.log("Public PWA and isolated account routing passed.");
} finally {
  server.kill("SIGTERM");
}
