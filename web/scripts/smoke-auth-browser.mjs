// Run from web/ on Node 24 with Chrome installed. The anonymous build blocks
// login by design. Make a separate, disposable two-route build, with a dummy
// key and synthetic auth responses. No installed user profile or mail service.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { basename, join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { deployment, qaApis, qaDb } from "../lib/deployment.ts";
import { loginCopy } from "../lib/loginCopy.ts";
import { authIssueMessage } from "../lib/authFeedback.ts";

async function until(condition, message) {
  for (let n = 0; n < 150; n++) {
    const value = await condition();
    if (value) return value;
    await wait(100);
  }
  throw Error(message);
}

async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  await new Promise(done => server.close(done));
  return port;
}

// Installed on every navigation before hydration. Only local fetches and
// three explicitly simulated SDK endpoints are available. Chrome additionally
// blocks external traffic, including requests made outside window.fetch.
function simulateAuth(db, key) {
  const real = window.fetch.bind(window);
  const calls = [];
  window.fixture = { calls, unexpected: false };
  window.fetch = async (resource, init) => {
    const req = new Request(resource, init);
    const u = new URL(req.url);
    if (u.origin === location.origin) {
      if (u.pathname === "/app/auth/provider") return Response.json({ enabled: false });
      return real(resource, init);
    }
    const path = u.pathname.replace(/^\/auth\/v1\//, "");
    if (u.origin !== db || req.method !== "POST" || req.headers.get("apikey") !== key ||
        !["signup", "token", "recover"].includes(path)) {
      window.fixture.unexpected = true;
      throw Error("Unexpected external request");
    }
    const { email, data } = await req.json();
    calls.push({ path, email, data, redirect: u.searchParams.get("redirect_to") });
    if (path === "signup") {
      if (location.pathname.startsWith("/en/")) {
        return Response.json({ error_code: "user_already_exists", msg: "Already registered (private provider detail)" },
          { status: 422 });
      }
      return Response.json({ id: crypto.randomUUID(), email });
    }
    if (path === "recover") return Response.json({});
    return Response.json({ msg: "Invalid login credentials (private provider detail)" }, { status: 400 });
  };
}

// Run inside the actual hydrated page. Use native form events so validation,
// React, the Supabase client, dialog focus and Next routing all take part.
async function exercise(lang, t, invalid, unavailable) {
  let page = document.querySelector(".ks-login-page");
  const path = lang === "en" ? "/en/app/login" : "/app/login";
  const email = "auth-smoke@example.invalid";
  const { calls } = window.fixture;
  const el = selector => page.querySelector(selector);
  const assert = (ok, msg) => { if (!ok) throw Error(lang + ": " + msg); };
  const check = async (condition, msg) => {
    for (let n = 0; n < 100; n++) {
      if (condition()) return;
      await new Promise(done => setTimeout(done, 50));
    }
    assert(false, msg);
  };
  const input = async (name, value) => {
    const field = el("#web-" + name);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise(done => setTimeout(done, 0));
    assert(el("#web-" + name).value === value, "field did not accept " + name);
  };
  const click = label => {
    const button = Array.from(page.querySelectorAll("button")).find(b => b.textContent === label);
    assert(button && !button.disabled && button.getClientRects().length, "missing button " + label);
    button.click();
  };
  const alert = text => check(() => el('[role="alert"]')?.textContent === text, "missing alert: " + text);
  // HTML and the Next router can both be present before React hydrates the
  // Suspense boundary. Confirm that a harmless toggle works before typing.
  await check(() => {
    page = document.querySelector(".ks-login-page");
    if (!page || !el("#web-password")) return false;
    if (el("#web-password").type === "text") return true;
    el("button[aria-pressed]")?.click();
    return false;
  }, "password visibility toggle did not hydrate");
  click(t.hidePassword);
  await check(() => el("#web-password").type === "password", "hide password");
  assert(document.documentElement.scrollWidth <= innerWidth, "horizontal overflow");
  if (lang === "en") click(t.signupLink);
  await check(() => el("#web-name") && el("h1").textContent === t.headingRegister, "registration form");
  await input("name", "  Test Person  ");
  await input("nickname", "Tester");
  await input("email", email);
  await input("password", "weakpassword");
  click(t.submitRegister);
  await alert(t.weakPassword);
  assert(!calls.length, "weak password reached auth");
  await input("password", "Example9!" + crypto.randomUUID());
  click(t.showPassword);
  await check(() => el("#web-password").type === "text", "show password");
  click(t.submitRegister);
  await check(() => location.pathname === path && location.search === "?registration=accepted" &&
    el("dialog")?.open && !el("#web-name"), "return to localized login with dialog");
  const signup = calls[0];
  assert(signup?.path === "signup" && signup.email === email && signup.data.full_name === "Test Person" &&
    signup.data.nickname === "Tester" && signup.redirect === location.origin + "/app/auth/callback", "signup payload");
  assert(!el("#web-password").value && el("#web-password").type === "password", "password cleanup");
  assert(el("#registration-confirmation-description").textContent === t.confirmationInstructions, "email instructions");
  assert(!page.innerText.includes("private provider detail"), "account status leaked");
  click(t.confirmationDismiss);
  await check(() => !location.search && !el("dialog").open && document.activeElement === el("#web-email"), "dismiss modal");
  await input("email", "");
  click(t.forgot);
  await alert(t.resetEmailRequired);
  assert(calls.length === 1, "empty email reached auth");
  await input("email", email);
  click(t.forgot);
  await check(() => el('[role="status"]')?.textContent === t.resetSuccess, "reset message");
  const reset = calls[1];
  const target = new URL(reset.redirect);
  assert(reset.path === "recover" && reset.email === email && target.origin === location.origin &&
    target.pathname === "/app/auth/callback" && target.searchParams.get("next") === path.replace("login", "password-reset"), "reset callback");
  await input("password", "wrong");
  click(t.submitLogin);
  await alert(invalid);
  assert(!page.innerText.includes("private provider detail"), "provider detail leaked");
  click(t.google);
  await alert(unavailable);
  assert(!window.fixture.unexpected && calls.length === 3 && calls[2].path === "token", "auth call sequence");
}

const root = mkdtempSync(resolve("../.ks-auth-"));
const profile = join(root, ".profile");
const key = "sb_publishable_local_browser_fixture";
const env = {
  PATH: process.env.PATH, HOME: root, NEXT_TELEMETRY_DISABLED: "1", VERCEL_ENV: "preview",
  NEXT_PUBLIC_SUPABASE_URL: qaDb, NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
  API_BASE_URL: qaApis.at(-1), ADMIN_API_BASE_URL: qaApis.at(-1),
  NODE_OPTIONS: "--require=" + JSON.stringify(resolve("scripts/smoke-auth-local.cjs")),
};
const children = [];
function launch(binary, args) {
  const child = spawn(binary, args, { cwd: root, stdio: "inherit", env });
  child.on("error", error => console.error(error.message));
  children.push(child);
  return child;
}
let socket;
try {
  assert.equal(deployment(env).mode, "qa");
  cpSync(".", root, { recursive: true, filter: file => file === "." ||
    (!basename(file).startsWith(".") && !["node_modules","test","tsconfig.tsbuildinfo"].includes(basename(file))) });
  const analytics = join(root, "public/_vercel/speed-insights");
  mkdirSync(analytics, { recursive: true });
  writeFileSync(join(analytics, "script.js"), "// No analytics in the local smoke build");
  symlinkSync(resolve("node_modules"), join(root, "node_modules"), "dir");
  const next = (...args) => launch(process.execPath, ["node_modules/next/dist/bin/next", ...args]);
  const build = next("build", "--webpack", "--debug-build-paths", "app/**/app/login/page.tsx");
  assert.equal((await once(build, "exit"))[0], 0, "Login build failed");
  const port = await freePort();
  const origin = "http://127.0.0.1:" + port;
  next("start", "-H", "127.0.0.1", "-p", String(port));
  await until(() => fetch(origin + "/app/login", { redirect: "manual", signal: AbortSignal.timeout(3000) })
    .then(r => r.ok, () => false), "Login server unavailable");
  launch(process.env.CHROME_BIN || "google-chrome", ["--headless", "--disable-background-networking",
    "--no-first-run", "--disable-extensions", "--disable-gpu", "--proxy-server=127.0.0.1:1",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--user-data-dir=" + profile,
    "--remote-debugging-port=0", "about:blank"]);
  const debug = await until(() => {
    try { return Number(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]); }
    catch { return 0; }
  }, "Chrome did not start");
  const tabs = await (await fetch("http://127.0.0.1:" + debug + "/json/list")).json();
  socket = new WebSocket(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await once(socket, "open");
  let sequence = 0;
  async function command(method, params = {}) {
    const id = ++sequence;
    const listener = new AbortController();
    let timeout;
    try {
      return await new Promise((resolve, reject) => {
        timeout = setTimeout(() => reject(Error("Chrome timed out on " + method)), 30000);
        socket.addEventListener("message", event => {
          const reply = JSON.parse(event.data);
          if (reply.id !== id) return;
          if (reply.error) reject(Error(reply.error.message));
          else resolve(reply.result);
        }, { signal: listener.signal });
        socket.send(JSON.stringify({ id, method, params }));
      });
    } finally {
      clearTimeout(timeout);
      listener.abort();
    }
  }
  async function evaluate(expression) {
    const r = await command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || "Browser test failed");
    return r.result.value;
  }
  await command("Page.enable");
  await command("Page.addScriptToEvaluateOnNewDocument", {
    source: "(" + simulateAuth + ")(..." + JSON.stringify([qaDb, key]) + ")",
  });
  for (const [lang, width] of [["bg", 360], ["en", 1280]]) {
    await command("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    if (lang === "bg") await command("Page.navigate", { url: origin + "/app/login?mode=register" });
    else await evaluate('document.querySelector("a.ks-lang").click()');
    await until(() => evaluate('document.documentElement.lang === "' + lang + '" && ' +
      '!!window.next?.router && !!document.querySelector(".ks-login-page h1")').catch(() => false),
      "Login did not hydrate for " + lang);
    const args = [lang, loginCopy[lang], authIssueMessage("invalid_credentials", lang), authIssueMessage("provider_disabled", lang)];
    await evaluate("(" + exercise + ")(..." + JSON.stringify(args) + ")");
    console.log("Chrome " + lang + " at " + width + "px: signup, recovery and rejected login passed with mocked auth.");
  }
} finally {
  socket?.close();
  for (const child of children.reverse()) {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) continue;
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    const timer = setTimeout(() => child.kill("SIGKILL"), 3000);
    await exited;
    clearTimeout(timer);
  }
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
