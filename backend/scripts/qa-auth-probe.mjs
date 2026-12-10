// Explicitly enabled private Preview build only. No HTTP route or runtime arguments.
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const ref = "bzetosmkckoqnbcrgmwd";
const origin = `https://${ref}.supabase.co`;
const branch = "fix/backend-npm-script-approval";
const check = ok => { if (!ok) throw new Error("QA auth check failed"); };

function credential(value, service) {
  check(typeof value === "string" && value.length >= 24 && !/\s/.test(value));
  if (value.startsWith(service ? "sb_secret_" : "sb_publishable_")) return value;
  // Legacy JWTs must name this project and the appropriate role.
  const parts = value.split(".");
  check(parts.length === 3);
  const { ref: project, role } = JSON.parse(Buffer.from(parts[1], "base64url").toString());
  check(project === ref && role === (service ? "service_role" : "anon"));
  return value;
}

export function enabled(e) {
  const target = e.KOSHIYAM_QA_AUTH_CHECK_SHA;
  if (!target || target !== e.VERCEL_GIT_COMMIT_SHA) return false;
  check(/^[a-f0-9]{40}$/.test(target) && e.VERCEL_GIT_COMMIT_REF === branch);
  check(e.VERCEL === "1" && e.VERCEL_ENV === "preview" && (!e.VERCEL_TARGET_ENV || e.VERCEL_TARGET_ENV === "preview"));
  check(e.PLANNER === "library" && e.SUPABASE_URL === origin);
  return true;
}

function fixture() {
  const id = randomUUID();
  return { id, seeded:new Set(), email: `qa-auth-${id}@koshiyam.invalid`, marker: randomUUID(),
    password: randomBytes(32).toString("base64url") + "Aa9!" };
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ledgers = ["meal_swap_receipts_v2", "menu_reservations"];
const privateTables = new Map([
  ["preferences", "user_id"], ["menus", "user_id"], ["grocery_items", "user_id"], ["loyalty_cards", "owner_id"],
]);

function owned(user, a) {
  check(user?.id === a.id && user.email === a.email && user.app_metadata?.qa_probe === a.marker);
}

// Restrict the SDK itself. Reject secondary hosts, redirects and unscoped queries.
export function qaFetch(accounts) {
  return (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    check(url.origin === origin && !url.username && !url.password);
    const path = url.pathname, method = req.method;
    const ids = accounts.map(a => a.id);
    const table = path.startsWith("/rest/v1/") ? path.slice(9) : "";
    const ownerKey = table === "profiles" ? "id" : privateTables.get(table);
    const scoped = ownerKey && url.searchParams.getAll(ownerKey).length === 1 &&
      ids.some(id => url.searchParams.get(ownerKey) === "eq." + id);
    const allowed =
      (path === "/auth/v1/admin/users" && method === "POST") ||
      (ids.some(id => path === "/auth/v1/admin/users/" + id) && ["GET","DELETE"].includes(method)) ||
      (path === "/auth/v1/user" && method === "GET") ||
      (path === "/auth/v1/token" && method === "POST" && ["password","refresh_token"].includes(url.searchParams.get("grant_type"))) ||
      (path === "/auth/v1/logout" && method === "POST" && url.searchParams.get("scope") === "local") ||
      (ledgers.includes(table) && method === "GET" && url.searchParams.get("select") === "user_id" &&
        url.searchParams.get("limit") === "0" && ids.some(id => url.searchParams.get("user_id") === "eq." + id)) ||
      (scoped && ["GET","PATCH"].includes(method)) ||
      (privateTables.has(table) && method === "POST" && ids.includes(JSON.parse(init.body)[ownerKey]));
    check(allowed);
    return fetch(req, { redirect:"error", signal:AbortSignal.timeout(12000) });
  };
}

async function profile(client, id, update) {
  const table = client.from("profiles");
  const query = update ? table.update({ display_name:update }).eq("id",id).select("id,display_name")
    : table.select("id,display_name").eq("id",id);
  const {data,error} = await query;
  check(!error && Array.isArray(data));
  return data;
}

async function verifyOwn(a, write = false) {
  const name = "KoShiYam QA " + a.id.slice(0,8);
  const rows = await profile(a.client, a.id, write ? name : undefined);
  check(rows.length === 1 && rows[0].id === a.id && rows[0].display_name === name);
}

const fixtureDate = "2026-01-01";
function examples(id) {
  const menu = randomUUID();
  return [
    ["preferences", { user_id:id, budget_eur:10 }, "budget_eur", 11],
    ["menus", { id:menu, user_id:id, status:"archived", budget_eur:10, days:1,
      household_portions:1, start_date:fixtureDate }, "budget_eur", 11],
    ["grocery_items", { user_id:id, menu_id:menu, ingredient_id:"rice", display_name:"QA synthetic",
      packs:1, shop_on:fixtureDate, quantity_needed:1, unit:"kg", unit_price_eur:1,
      cost_eur:1, regular_cost_eur:1, risk:"stable", category:"other", price_source:"baseline",
      checked:false }, "checked", true],
    ["loyalty_cards", { owner_id:id, chain_code:"other", label:"QA synthetic",
      barcode_value:"TEST-ONLY-" + randomUUID(), barcode_format:"QR_CODE" }, "label", "QA denied"],
  ];
}

async function checkPrivate(admin, a, b, table, row, field, change) {
  const owner = privateTables.get(table);
  const read = client => client.from(table).select(field).eq(owner,a.id);
  const write = (client,value) => client.from(table).update({[field]:value}).eq(owner,a.id).select(field);
  const unchanged = ({data,error}) => {
    check(!error && data?.length === 1 && data[0][field] === row[field]);
  };
  a.seeded.add(table); // Verify cleanup even if the insert response is lost.
  const seeded = await admin.from(table).insert(row);
  check(!seeded.error);
  unchanged(await read(a.client));
  if (table !== "menus") unchanged(await write(a.client,row[field]));
  const other = await read(b.client);
  check(!other.error && other.data?.length === 0);
  const denied = await write(b.client,change);
  // Menus have no authenticated UPDATE grant. The other tables exercise RLS.
  check(denied.error?.code === "42501" || (!denied.error && denied.data?.length === 0));
  unchanged(await read(a.client));
}

async function cleanup(admin, a) {
  const found = await admin.auth.admin.getUserById(a.id);
  if (!(found.error?.status === 404 && found.error.code === "user_not_found")) {
    check(!found.error);
    owned(found.data.user, a); // Never delete an unknown ID, changed email or mismatched marker.
    const removed = await admin.auth.admin.deleteUser(a.id);
    check(!removed.error);
    const gone = await admin.auth.admin.getUserById(a.id);
    check(gone.error?.status === 404 && gone.error.code === "user_not_found");
  }
  check(!a.unresolved && (await profile(admin, a.id)).length === 0);
  for (const table of a.seeded) {
    const owner = privateTables.get(table);
    const gone = await admin.from(table).select(owner).eq(owner,a.id);
    check(!gone.error && gone.data?.length === 0);
  }
}

export async function run() {
  let stage = "gate", admin, result;
  const accounts = [];
  try {
    if (!enabled(process.env)) return "SKIP";
    stage = "keys";
    const publicKey = credential(process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY, false);
    const secret = credential(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY, true);
    const client = key => createClient(origin, key, {
      auth:{ persistSession:false, autoRefreshToken:false, detectSessionInUrl:false, debug:false },
      global:{ fetch:qaFetch(accounts) },
    });
    admin = client(secret);
    for (let i=0; i<2; i++) {
      const a = fixture();
      accounts.push(a); // Preassigned UUID also lets cleanup check for a commit after a lost reply.
      stage = "create";
      const created = await admin.auth.admin.createUser({
        id:a.id, email:a.email, password:a.password, email_confirm:true,
        app_metadata:{qa_probe:a.marker}, user_metadata:{full_name:"KoShiYam QA"},
      });
      check(!created.error);
      const returned = created.data.user;
      if (returned?.id !== a.id) {
        a.unresolved = true;
        check(uuid.test(returned?.id) && returned.email === a.email &&
          returned.app_metadata?.qa_probe === a.marker && !accounts.some(other => other.id === returned.id));
        a.id = returned.id;
        a.unresolved = false;
      }
      owned(returned, a);
      stage = "sign-in";
      a.client = client(publicKey);
      const signed = await a.client.auth.signInWithPassword({email:a.email, password:a.password});
      check(!signed.error && !!signed.data.session?.refresh_token);
      owned(signed.data.user, a);
      stage = "refresh";
      const renewed = await a.client.auth.refreshSession();
      check(!renewed.error && !!renewed.data.session?.refresh_token);
      a.refresh = renewed.data.session.refresh_token;
      const live = await a.client.auth.getUser();
      check(!live.error);
      owned(live.data.user, a);
      stage = "own-profile";
      await verifyOwn(a, true);
      await verifyOwn(a);
    }
    for (const [a,b] of [accounts,[...accounts].reverse()]) {
      stage = "cross-profile";
      check((await profile(a.client, b.id)).length === 0);
      check((await profile(a.client, b.id, "KoShiYam QA denied")).length === 0);
      await verifyOwn(b);
    }
    const [owner,other] = accounts;
    for (const sample of examples(owner.id)) {
      stage = "isolation-" + sample[0];
      await checkPrivate(admin, owner, other, ...sample);
    }
    const probeLedgers = process.env.ATOMIC_SWAP_ENABLED === "1";
    if (probeLedgers) {
      const anonymous = client(publicKey);
      for (const table of ledgers) {
        stage = "privileges-" + table;
        for (const identity of [anonymous, owner.client]) {
          const out = await identity.from(table).select("user_id").eq("user_id",owner.id).limit(0);
          check(!out.data && out.error?.code === "42501");
        }
      }
    }
    for (const a of accounts) {
      stage = "sign-out";
      const signedOut = await a.client.auth.signOut({scope:"local"});
      const after = await a.client.auth.getSession();
      check(!signedOut.error && !after.error && after.data.session === null);
      stage = "revocation";
      const blocked = await client(publicKey).auth.refreshSession({refresh_token:a.refresh});
      check(!blocked.data.session && [400,401].includes(blocked.error?.status) &&
        ["refresh_token_not_found","refresh_token_already_used","session_not_found"].includes(blocked.error.code));
    }
    result = "PASS sign-in refresh own-profile cross-profile preferences menus grocery_items loyalty_cards sign-out revocation";
    if (probeLedgers) result += " ledgers-denied";
  } catch {
    result = "FAIL " + stage;
  } finally {
    let clean = true;
    for (const a of accounts) {
      try { await cleanup(admin, a); }
      catch { clean = false; } // Still check the other fixture.
    }
    if (accounts.length) result += clean ? " cleanup-verified" : " FAIL cleanup-unverified";
  }
  return result;
}

if (import.meta.main) {
  // A standalone process only. SDK errors must not log response bodies or credentials.
  console.warn = console.error = console.log = console.debug = console.info = () => {};
  const outcome = await run();
  process.stdout.write("KOSHIYAM_QA_AUTH " + outcome + "\n");
  if (outcome.includes("FAIL")) process.exitCode = 1;
}
