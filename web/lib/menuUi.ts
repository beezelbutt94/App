/** A menu run cannot outlive the API function, so a menu still "generating" after this long was stopped mid-run. */
export const STALE_GENERATING_MS = 10 * 60_000;

/** Still being generated: "generating" and started within the last ten minutes (an older one never finishes). */
export function isGenerating(menu:{status:string;created_at?:string|null},now=Date.now()):boolean{
 if(menu.status!=="generating")return false;
 const started=menu.created_at?Date.parse(menu.created_at):NaN;
 return !Number.isFinite(started)||started>now-STALE_GENERATING_MS;
}

export function canShowFirstFreePlan(freePlansUsed:number|null|undefined,menus:readonly {status:string;created_at?:string|null}[],now=Date.now()):boolean{
 return freePlansUsed===0 && !menus.some(m=>m.status==="ready"||isGenerating(m,now));
}
