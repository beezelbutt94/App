import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type Handler = (event: Record<string, unknown>) => void;

/** Runs public/sw.js against an in-memory Cache API whose writes can be made to fail. */
function worker(options: { putFails?: boolean; entries?: string[] } = {}) {
  const handlers = new Map<string, Handler>();
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return {
      match: async (r: Request) => store.get(r.url)?.clone(),
      put: async (r: Request, res: Response) => {
        if (options.putFails) throw new DOMException("quota", "QuotaExceededError");
        store.set(r.url, res);
      },
      add: async (url: string) => { store.set(url, new Response("offline")); },
      keys: async () => [...store.keys()].map((url) => new Request(url)),
      delete: async (r: Request) => store.delete(r.url),
    };
  };
  const caches = { open, keys: async () => [...stores.keys()], delete: async (k: string) => stores.delete(k), match: async () => undefined };
  const self = {
    location: { origin: "https://koshiyam.app" },
    addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };
  const fetch = async () => new Response("chunk", { status: 200 });
  new Function("self", "caches", "fetch", readFileSync(join(__dirname, "..", "public", "sw.js"), "utf8"))(self, caches, fetch);
  return { handlers, stores, open };
}

async function request(w: ReturnType<typeof worker>, path: string) {
  let response: Promise<Response> | undefined;
  const pending: Promise<unknown>[] = [];
  w.handlers.get("fetch")!({
    request: new Request(`https://koshiyam.app${path}`),
    respondWith: (p: Promise<Response>) => { response = p; },
    waitUntil: (p: Promise<unknown>) => { pending.push(p); },
  });
  const result = await response!;
  await Promise.all(pending);
  return result;
}

describe("service worker static cache", () => {
  it("returns a downloaded script even when the cache cannot store it (full quota)", async () => {
    const w = worker({ putFails: true });
    const response = await request(w, "/_next/static/chunks/app-1.js");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("chunk");
  });

  it("keeps the static cache bounded across releases", async () => {
    const w = worker();
    for (let i = 0; i < 400; i++) await request(w, `/_next/static/chunks/c${i}.js`);
    const sizes = [...w.stores.values()].map((s) => s.size);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(300);
  });
});

describe("the /offline address", () => {
  it("sends visitors to the real offline page instead of a placeholder", () => {
    const page = readFileSync(join(__dirname, "..", "app", "(bg)", "offline", "page.tsx"), "utf8");
    expect(page).toContain('permanentRedirect("/offline.html")');
    expect(page).not.toMatch(/<button/);
  });
});

describe("the offline page kept by installed copies", () => {
  it("gets a new cache name whenever the offline page changes", () => {
    const worker = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
    const page = readFileSync(join(process.cwd(), "public/offline.html"));
    const cache = /const CACHE="([^"]+)"/.exec(worker)?.[1];
    // A browser fetches the page again only when the worker file changes. After changing public/offline.html, give
    // CACHE in public/sw.js a new name, then record the new pair here.
    expect({ cache, page: createHash("sha256").update(page).digest("hex") }).toEqual({
      cache: "koshiyam-offline-shell-v5",
      page: "41d35febf7eb8b74d9031d9f0b1cd28061e227802f4e4a38172d5b67ccf9340a",
    });
  });
});
