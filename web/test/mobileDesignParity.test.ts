import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
const source=(p:string)=>readFileSync(resolve(process.cwd(),p),"utf8");
describe("mobile design parity",()=>{
 it("uses the public brand mark in the authenticated shell without public acquisition controls",()=>{
  const shell=source("components/AppShell.tsx");
  expect(shell).toContain("ks-brand-icon");
  expect(shell).not.toContain("Android");
  expect(shell).toContain("OfflineSignOut userId={userId}");
  expect(shell).toContain("FounderAdminLink");
  expect(shell).not.toContain("#download");
  expect(shell).not.toContain("koshiyam.apk");
 });
 it("uses the responsive authentication layout and web-only copy",()=>{
  expect(source("components/UserLoginForm.tsx")).toContain('className="wrap ks-login-page"');
  expect(source("lib/loginCopy.ts")).not.toContain("Android");
 });
 it("preserves readable footer links and compact workspace styles",()=>{
  const css=source("app/globals.css");
  expect(css).toContain("footer.site.ks-footer .ks-footer-inner a");
  expect(css).toContain(".app-header-actions{flex-wrap:nowrap");
  expect(css).toContain(".ks-login-page .card.form");
  expect(css).toContain(".ks-login-page{width:100%;max-width:530px");
  expect(css).toContain("@media(max-width:360px){.app-header-actions{flex-wrap:wrap}");
 });
});
