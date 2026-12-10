import {afterEach, beforeEach, expect, it, vi} from "vitest";
const m = vi.hoisted(() => ({
  lease: {userId:"a", generation:"first"}, invalidate:vi.fn(), save:vi.fn(),
  cleanup:undefined as (()=>void)|undefined,
}));
vi.mock("react", () => ({useEffect:(start:()=>()=>void)=>{ m.cleanup=start(); }}));
vi.mock("@/lib/offlineSession", () => ({offlineSessionLease:async()=>m.lease}));
vi.mock("@/lib/offlineDb", () => ({invalidateOfflineLease:m.invalidate}));
vi.mock("@/lib/shoppingClient", () => ({
  flushChecks:async()=>({sent:0,signedOut:false}), saveSnapshot:m.save, SNAPSHOT_MIN_INTERVAL_MS:0,
}));
import OfflineSync from "../components/OfflineSync";

beforeEach(()=>{
  vi.clearAllMocks();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("navigator", {onLine:true});
});
afterEach(()=>{ m.cleanup?.(); vi.unstubAllGlobals(); });

it.each([401,403])("clears the captured cache lease when the snapshot API returns %s", async status=>{
  vi.stubGlobal("fetch",async()=>new Response(null,{status}));
  OfflineSync({userId:"a"});
  await vi.waitFor(()=>expect(m.invalidate).toHaveBeenCalledWith(m.lease));
  expect(m.save).not.toHaveBeenCalled();
});
it("clears stale data when there is no longer an accessible menu", async ()=>{
  vi.stubGlobal("fetch",async()=>Response.json({userId:"a",menu:null,groceries:[]}));
  OfflineSync({userId:"a"});
  await vi.waitFor(()=>expect(m.invalidate).toHaveBeenCalledWith(m.lease,false));
  expect(m.save).not.toHaveBeenCalled();
});
it("never stores a different account's authenticated snapshot", async ()=>{
  vi.stubGlobal("fetch",async()=>Response.json({userId:"b",menu:{id:"b",status:"ready",safety_check_passed:true},groceries:[]}));
  OfflineSync({userId:"a"});
  await vi.waitFor(()=>expect(m.invalidate).toHaveBeenCalledWith(m.lease));
  expect(m.save).not.toHaveBeenCalled();
});
