const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("../../backend/node_modules/esbuild");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { AppRouterContext } = require("next/dist/shared/lib/app-router-context.shared-runtime");
const dir = path.resolve("web");
const output = path.join(dir,"scripts",".qa-menu.cjs");
const publicData = JSON.parse(fs.readFileSync("qa/recipe-screenshots/menu.json","utf8"));
const id = "10000000-0000-4000-8000-000000000001";
const menu = {id, user_id:"fixture-household",status:"ready",start_date:"2026-12-02",days:7,plan:publicData.plan,
  budget_eur:publicData.budget,total_cost_eur:publicData.total,price_data_stale:false,safety_check_passed:true};
const tables = {menus:menu,grocery_items:publicData.groceries,personal_recipe_drafts:[]};
globalThis.qaSessionClient = async () => ({
  auth:{getUser:async()=>({data:{user:{id:"fixture-household"}},error:null})},
  from(table){
    if (!(table in tables)) throw new Error(table);
    const chain={select(){return chain},eq(){return chain},order(){return chain},limit(){return {data:tables[table],error:null}},maybeSingle(){return {data:tables[table],error:null}}};
    return chain;
  }
});
function findNodes(node,predicate) {
  if(!node || typeof node!=="object")return [];
  if(Array.isArray(node))return node.flatMap(x=>findNodes(x,predicate));
  return [...(predicate(node)?[node]:[]),...findNodes(node.props?.children,predicate)];
}
(async()=>{
  await esbuild.build({entryPoints:[dir+"/app/(bg)/app/menus/[id]/page.tsx"],outfile:output,bundle:true,platform:"node",format:"cjs",packages:"external",jsx:"automatic",plugins:[{name:"isolated-fixture-session",setup(b){
    b.onResolve({filter:/^@\/lib\/(mealPlanView|todayOverview|groceryPriceCoverage)$/},x=>({path:dir+"/"+x.path.slice(2)+".ts"}));
    b.onResolve({filter:/^@\/components\/MealSwap$/},()=>({path:dir+"/components/MealSwap.tsx"}));
    b.onResolve({filter:/^@\/lib\/supabase$/},()=>({path:"session",namespace:"qa"}));
    b.onResolve({filter:/^@\/components\/|\.\.\/\.\.\/recipes\/actions$/},x=>({path:x.path,namespace:"outside-captured-subtree"}));
    b.onLoad({filter:/.*/,namespace:"qa"},()=>({contents:"export const sessionClient=globalThis.qaSessionClient;"}));
    b.onLoad({filter:/.*/,namespace:"outside-captured-subtree"},()=>({contents:"const outside=()=>{throw new Error('Attempted to render an uncaptured component')}; export default outside; export const AppShell=outside; export const pinMealToBook=outside;"}));
  }}]});
  const MenuDetails=require(output).default;
  const page=await MenuDetails({params:Promise.resolve({id}),searchParams:Promise.resolve({})});
  const days=findNodes(page,n=>n.type==="section"&&n.props?.className==="card recipe-day");
  if(days.length!==7)throw Error("Expected seven days");
  const card=days.find(n=>findNodes(n,x=>x.type==="input"&&x.props?.name==="recipe_id"&&x.props.value.startsWith("lib-bg-sandwich-")).length);
  if(!card)throw Error("No converted sandwich in the real generated plan");
  const html=renderToStaticMarkup(React.createElement(AppRouterContext.Provider,{value:{}},card));
  const css=fs.readFileSync(dir+"/app/globals.css","utf8");
  fs.writeFileSync("qa/recipe-screenshots/menu.html",'<!doctype html><html lang="bg" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style></head><body><main class="wrap printable-menu"><section class="block" id="week-details"><div class="recipe-days">'+html+'</div></section></main></body></html>');
})().catch(err=>{console.error(err);process.exitCode=1;});
