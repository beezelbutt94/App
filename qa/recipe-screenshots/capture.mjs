import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdtempSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
const chrome=spawn("google-chrome",["--headless=new","--disable-gpu","--disable-dev-shm-usage","--disable-background-networking","--no-sandbox","--no-first-run","--hide-scrollbars","--remote-debugging-address=127.0.0.1","--remote-debugging-port=9222","--user-data-dir="+mkdtempSync(join(tmpdir(),"koshiyam-recipe-qa-")),"about:blank"],{stdio:["ignore","ignore","ignore"]});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
  let ready=false;
  for(let n=0;n<100;n++){try{const p=await fetch("http://127.0.0.1:9222/json/version");if(p.ok){ready=true;break;}}catch{}await sleep(100);}
  assert.ok(ready,"Runner's preinstalled Chrome did not start");
  const [page]=(await(await fetch("http://127.0.0.1:9222/json/list")).json()).filter(t=>t.type==="page");
  const socket=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{socket.onopen=ok;socket.onerror=fail;});
  let id=0;const waiting=new Map();
  socket.onmessage=({data})=>{const r=JSON.parse(data);if(waiting.has(r.id)){const [ok,fail]=waiting.get(r.id);waiting.delete(r.id);if(r.error)fail(Error(r.error.message));else ok(r.result);}};
  const command=(method,params={})=>new Promise((ok,fail)=>{const n=++id;waiting.set(n,[ok,fail]);socket.send(JSON.stringify({id:n,method,params}));});
  const evaluate=async expression=>{const r=await command("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
  await command("Page.enable");
  await command("Runtime.enable");
  for(const [name,width,height] of [["mobile",390,844],["desktop",960,900]]){
    await command("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1.5,mobile:false});
    await command("Page.navigate",{url:pathToFileURL(resolve("qa/recipe-screenshots/menu.html")).href});
    let dom=false;for(let i=0;i<100&&!dom;i++){try{dom=await evaluate("!!document.querySelector('.recipe-day .recipe-meal')");}catch{}if(!dom)await sleep(50);}
    assert.ok(dom);
    const evidence=await evaluate("(async () => { const meal=[...document.querySelectorAll('details')].find(x=>x.querySelector('input[name=recipe_id]')?.value.startsWith('lib-bg-sandwich-')); if(!meal.open)meal.querySelector('summary').click(); await document.fonts.ready; await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); const b=document.querySelector('.recipe-day').getBoundingClientRect();return {x:b.x+scrollX,y:b.y+scrollY,width:b.width,height:b.height,opened:meal.open,steps:meal.querySelectorAll('ol li').length,items:meal.querySelectorAll('ul li').length,title:meal.querySelector('strong').innerText,url:[...meal.querySelectorAll('a')].find(a=>a.innerText.includes('Кулинарен източник'))?.href,overflow:document.documentElement.scrollWidth>innerWidth};})()");
    assert.ok(evidence.opened&&evidence.steps===4&&evidence.items===8&&!evidence.overflow&&evidence.title.includes("шопски")&&evidence.url?.startsWith("https://"),JSON.stringify(evidence));
    const {x,y,width:w,height:h}=evidence;
    const shot=await command("Page.captureScreenshot",{format:"png",captureBeyondViewport:true,fromSurface:true,clip:{x,y,width:w,height:h,scale:1}});
    const file="qa-output/koshiyam-generated-menu-"+name+".png";
    const bytes=Buffer.from(shot.data,"base64");assert.ok(bytes.length>25000);writeFileSync(file,bytes);console.log(name,evidence.title,evidence.url,w,h,bytes.length);
  }
  socket.close();
}finally{chrome.kill();}
