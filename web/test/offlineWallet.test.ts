import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {IDBFactory, IDBKeyRange} from "fake-indexeddb";
import {afterEach, beforeEach, expect, it, vi} from "vitest";
import {activateOfflineUser, invalidateOfflineLease, openOfflineDb, purgeOfflineCache, readOffline, updateWallet, walletRevision} from "../lib/offlineDb";
import {downloadWallet} from "../lib/offlineWallet";
import {offlineWalletEnabled} from "../lib/offlineWalletFlag";

const state=vi.hoisted(()=>({query:vi.fn(),value:"SYNTHETIC-CODE",user:"a" as string|null}));
vi.mock("@/lib/userApi", ()=>({
  noStore:{"Cache-Control":"no-store"},
  userApi:async()=>({
    user:state.user?{id:state.user}:null,
    db:{from:()=>({
      select:()=>({eq:()=>({eq:(column:string,value:string)=>({maybeSingle:async()=>{
        state.query(column,value);
        return {data:{barcode_value:state.value,barcode_format:"CODE_128"}};
      }})})}),
    })},
  }),
}));
import {GET} from "../app/(bg)/app/cards/[id]/barcode/route";

const card={id:"00000000-0000-4000-8000-000000000001",chain:"Test"};
const signal=()=>new AbortController().signal;
const route:typeof fetch=async(url,options)=>GET(new Request("https://unit.invalid"+url,options),{params:Promise.resolve({id:card.id})});
beforeEach(()=>{
  state.user="a";state.query.mockClear();
  vi.stubGlobal("indexedDB",new IDBFactory());vi.stubGlobal("IDBKeyRange",IDBKeyRange);
  vi.stubGlobal("BroadcastChannel",undefined);
  vi.stubEnv("VERCEL_ENV","preview");vi.stubEnv("KOSHIYAM_OFFLINE_WALLET","1");
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();});

class Node {
  children:Node[]=[];textContent="";src="";
  constructor(public tag:string){}
  append(child:Node){this.children.push(child)}
  replaceChildren(){this.children=[]}
  images():Node[]{return this.tag==="img"?[this]:this.children.flatMap(child=>child.images())}
}
async function openDocument(){
  const root=new Node("main"), events=new Map<string,()=>Promise<void>>();
  const document={getElementById:(id:string)=>id==="content"?root:new Node("div"),createElement:(tag:string)=>new Node(tag)};
  const window={crypto,location:{pathname:"/app/cards"},addEventListener:(key:string,fn:()=>Promise<void>)=>events.set(key,fn),setTimeout:()=>0};
  const source=readFileSync("public/offline.html","utf8").split("<script>")[1]!.split("</script>")[0];
  await runInNewContext(source,{document,window,crypto,indexedDB,navigator:{onLine:false},TextEncoder,TextDecoder,Date});
  return {images:()=>root.images(),focus:()=>events.get("focus")!()};
}

it("requires the QA flag, correct account and authentication before querying a barcode",async()=>{
  const request=()=>route("/barcode?offline=1",{headers:{"X-Wallet-Owner":"a"}});
  vi.stubEnv("VERCEL_ENV","production");
  expect(offlineWalletEnabled()).toBe(false);
  expect((await request()).status).toBe(404);
  vi.stubEnv("VERCEL_ENV","preview");vi.stubEnv("KOSHIYAM_OFFLINE_WALLET","");
  expect((await request()).status).toBe(404);
  vi.stubEnv("KOSHIYAM_OFFLINE_WALLET","1");
  state.user="b";expect((await request()).status).toBe(409);
  state.user=null;expect((await request()).status).toBe(401);
  expect(state.query).not.toHaveBeenCalled();
});

it("renders a PNG from ciphertext without a menu, then hides it after removal",async()=>{
  const lease=await activateOfflineUser("a","one");
  expect((await openDocument()).images()).toHaveLength(0);
  await downloadWallet(lease,[card],signal(),route);
  expect(state.query).toHaveBeenCalledWith("owner_id","a");
  const local=await readOffline("meta","wallet","a");
  expect(JSON.stringify(local)).not.toContain(state.value);
  const db=await openOfflineDb();
  const request=db.transaction("meta").objectStore("meta").get("wallet");
  const stored=await new Promise(resolve=>{request.onsuccess=()=>resolve(request.result)});
  db.close();
  expect(stored).toHaveProperty("enc");
  expect(stored).not.toHaveProperty("payload");
  const view=await openDocument();
  expect(view.images()[0]?.src).toMatch(/^data:image\/png;base64,iVBORw0KGgo/);
  await updateWallet(lease,await walletRevision(lease),null);
  await view.focus();
  expect(view.images()).toHaveLength(0);
});

it("preserves a wallet on menu withdrawal but removes it on account switch",async()=>{
  const lease=await activateOfflineUser("a","one");
  await downloadWallet(lease,[card],signal(),route);
  await invalidateOfflineLease(lease,false);
  expect((await openDocument()).images()).toHaveLength(1);
  await activateOfflineUser("b","two");
  expect((await openDocument()).images()).toHaveLength(0);
});

it("expires wallet access at 24 hours",async()=>{
  const lease=await activateOfflineUser("a","one");
  await downloadWallet(lease,[card],signal(),route);
  const view=await openDocument();
  vi.spyOn(Date,"now").mockReturnValue(Date.now()+86400001);
  await view.focus();
  expect(view.images()).toHaveLength(0);
  expect((await openDocument()).images()).toHaveLength(0);
});

it.each(["image/svg+xml","image/png"])("rejects SVG even if mislabeled %s",async mime=>{
  const lease=await activateOfflineUser("a","one");
  await expect(downloadWallet(lease,[card],signal(),async()=>new Response("<svg/>",{headers:{"Content-Type":mime}}))).rejects.toThrow();
  expect(await readOffline("meta","wallet","a")).toBeNull();
});

it.each(["logout","remove"])("does not recreate a wallet if %s happens during download",async action=>{
  const lease=await activateOfflineUser("a","one");
  await expect(downloadWallet(lease,[card],signal(),async(url,options)=>{
    const result=await route(url,options);
    if(action==="logout")await purgeOfflineCache();
    else await updateWallet(lease,await walletRevision(lease),null);
    return result;
  })).rejects.toThrow();
  expect((await openDocument()).images()).toHaveLength(0);
});
