export function canShowFirstFreePlan(freePlansUsed:number|null|undefined,menus:readonly {status:string}[]):boolean{
 return freePlansUsed===0 && !menus.some(m=>m.status==="ready"||m.status==="generating");
}
