import React, { useEffect, useMemo, useState } from "react";
import "./KoShiYam.css";
import { escapeCsvCell } from "./csv";

type S = "confirmed"|"missing"|"failed"|"blocked"|"tentative";
type O = "not_run"|"pass"|"fail"|"blocked";
type V = "overview"|"gates"|"clients"|"stores"|"pipeline"|"quality"|"tests"|"issues"|"evidence";
type T = {id:string;name:string;profile:string;expected:string;actual:string;proof:string;result:O;next:string};
type I = {id:string;priority:"P0"|"P1"|"P2";name:string;status:S;owner:string;next:string;proof:string};
type JournalEntry = {id:string;date:string;kind:string;title:string;status:"tentative";link:string;sha:string;next:string};
const emptyJournal={kind:"PR",title:"",link:"",sha:"",next:""};
/** Journal entries are user notes, never authoritative CI or release verification. */
const base="https://github.com/beezelbutt94/App";
const pr=(n:number)=>base+"/pull/"+n;
const src=(p:string)=>base+"/blob/main/"+p;
const wf=(n:number)=>base+"/actions/runs/"+n;
const names:Record<S,string>={confirmed:"Потвърдено",missing:"Липсва",failed:"Неуспешно",blocked:"Блокирано",tentative:"Предварително"};
const results:Record<O,string>={not_run:"Неизпълнен",pass:"PASS",fail:"FAIL",blocked:"Блокиран"};
const gates:{id:string;name:string;status:S;owner:boolean;detail:string;next:string;link?:string}[]=[
{id:"automated_tests",name:"Автоматизирани тестове",status:"tentative",owner:false,detail:"Успешни CI и Room emulator за source SHA; без финален кандидат.",next:"Пълен CI и security за точния release SHA.",link:wf(41995715896)},
{id:"release_build",name:"Подписан release build",status:"tentative",owner:true,detail:"Signed APK в Draft PR #165, source e6f41aa; формалният gate в acceptance.json още е pending.",next:"Owner проверява metadata, реален upgrade 1.3.9 и приемане на точния hash.",link:pr(165)},
{id:"install_and_upgrade",name:"APK upgrade 1.3.9 → нова",status:"missing",owner:true,detail:"Няма тест на реално инсталиран подписан APK.",next:"Реално устройство, запазени Room данни/потребител."},
{id:"authentication",name:"Имейл и Google sign-in",status:"missing",owner:false,detail:"Няма доказан завършен login/confirmation на web и Android.",next:"Callback, expiry, reset, logout и founder RBAC.",link:pr(164)},
{id:"onboarding",name:"Домакинство и настройки",status:"missing",owner:false,detail:"Няма пълен two-client тест за деца, алергени и магазини.",next:"Домакинства 1–12 души, бюджет и специални дни."},
{id:"menus_and_safety",name:"10 менюта и алергенна безопасност",status:"missing",owner:false,detail:"Няма записани 10 преминати user теста.",next:"Разнообразие, порции, 14 алергена, смяна на рецепта."},
{id:"shopping_and_offline",name:"Покупки и offline sync",status:"missing",owner:false,detail:"Room migration CI ≠ end-to-end offline/sync.",next:"Грамажи, количество пакети, конфликт след reconnect.",link:wf(41995715905)},
{id:"billing",name:"Абонаменти",status:"missing",owner:false,detail:"Няма authenticated Stripe checkout/webhook/cancel тест.",next:"Trial, idempotency, refund, entitlements."},
{id:"privacy_and_deletion",name:"Поверителност и изтриване",status:"missing",owner:false,detail:"Липсва customer-level проверка на deletion и RLS.",next:"Два независими профила, отрицателен RLS тест."},
{id:"security",name:"Сигурност",status:"tentative",owner:false,detail:"Има unit и DB tests, но няма окончателен security sign-off.",next:"Advisor, dependency scan, signing, access checks."},
{id:"data_and_operations",name:"Миграции и операции",status:"blocked",owner:false,detail:"Recipe catalog и promo queue таблиците липсват в production.",next:"Test DB replay; сравнение на schema history и rollback."},
{id:"delivery_and_legal",name:"Доставка и правни документи",status:"missing",owner:true,detail:"Няма публикуван подписан APK; юридическите контакти очакват потвърждение.",next:"Проверен download hash и контактни данни.",link:pr(166)},
{id:"pilot_approval",name:"Owner приемане",status:"missing",owner:true,detail:"Няма SHA на приет release candidate.",next:"Документирано решение за конкретната версия."}
];
const pipeline:{name:string;status:S;detail:string}[]=[
{name:"01 · Одобрени URL и robots/terms",status:"missing",detail:"Няма проверени live source URLs."},
{name:"02 · Conditional HEAD / ETag",status:"confirmed",detail:"promoDelta.ts: whitelist, HEAD, timeout и седмична сверка; код, не production резултат."},
{name:"03 · RLS queue",status:"tentative",detail:"SQL е в Draft PR #146; production schema няма таблиците."},
{name:"04 · Lease / retry / dead-letter",status:"missing",detail:"Няма завършен durable worker."},
{name:"05 · Firecrawl async + verified webhook",status:"missing",detail:"Няма свързан и тестван provider callback."},
{name:"06 · Deterministic card extractor",status:"missing",detail:"Задължителна сегментация на source cards."},
{name:"07 · SHA-256 parse-shape cache",status:"confirmed",detail:"Python имплементация и DB adapter; кешът е празен в production."},
{name:"08 · Cheap / premium / manual review",status:"tentative",detail:"AnthropicPromoParser съществува; orchestration и review writer не са свързани."},
{name:"09 · Cost/usage meter + budget cap",status:"missing",detail:"80% cache hits е unit-test сценарий, не production metric."},
{name:"10 · Canonical price approval",status:"blocked",detail:"Не публикувай AI цена без източник, валидност и review."}
];
const clients:{name:string;status:S;detail:string;next:string}[]=[
{name:"Google sign-in · Web",status:"missing",detail:"OAuth redirect е наблюдаван, но successful callback не е проверен.",next:"Fresh-user OAuth E2E и token refresh."},
{name:"Email verification / reset",status:"missing",detail:"PR #164 е Draft; реално потвърждение по имейл не е доказано.",next:"Доставен линк, expire/replay, callback и session."},
{name:"Google бутон в APK",status:"tentative",detail:"Потребителят е съобщил за липсващ бутон; CI не доказва наличността му.",next:"Screenshot от инсталирания публичен APK 1.3.9."},
{name:"APK signing и publish",status:"tentative",detail:"Има подписан Draft APK в PR #165, но не е приет/публикуван.",next:"Частен upgrade 1.3.9 и приемане на hash от owner."},
{name:"Founder/admin / RBAC",status:"missing",detail:"Има 1 app_admins ред в DB, но няма два профила с проверени права.",next:"Founder и ordinary user: Android, Web, RLS и server-side."},
{name:"Offline-first и Room v6",status:"tentative",detail:"Room emulator миграция е успешна. CatalogSyncRepository не е закачен към UI/WorkManager.",next:"Process kill, online/offline, conflict и persistent ticks."}
];
const stores=[
["Kaufland","Special categories непотвърдени; няма доказан SKU coverage.","Съответствие по категория, източник и дата"],
["Lidl","Няма независим freshness report за веригата.","Проба срещу официална актуална оферта"],
["BILLA","Локални цени/категории не са измерени по магазин.","Sample coverage и loyalty условия"],
["METRO","Не са доказани мерните единици за пакети на едро.","Сравни kg, бр. и pack size"],
["T Market","Не е доказан latest flyer/price freshness.","Източник и expiry по артикул"],
["CBA","Липсва проверка за регионално покритие.","Градове, source mapping и срок"],
["Fantastico","Категориите и валидността не са потвърдени.","Детерминистичен продуктово-категориен QA"]
];

/** Snapshot from production SELECT aggregates at 2026-11-05, UTC. Not a claim of independent retailer accuracy. */
const priceSnapshot=[
{chain:"BILLA",code:"billa",rows:168896,valid:84383,seen7d:168896,last:"06:21"},
{chain:"CBA",code:"cba",rows:40266,valid:16122,seen7d:32304,last:"06:21"},
{chain:"Fantastico",code:"fantastico",rows:68395,valid:27498,seen7d:54968,last:"06:20"},
{chain:"Kaufland",code:"kaufland",rows:82653,valid:51251,seen7d:82615,last:"06:22"},
{chain:"Kome",code:"kome",rows:30015,valid:11960,seen7d:24038,last:"06:22"},
{chain:"Lidl",code:"lidl",rows:41475,valid:16655,seen7d:33299,last:"06:20"},
{chain:"METRO",code:"metro",rows:13829,valid:5560,seen7d:11121,last:"06:21"},
{chain:"Minimart",code:"minimart",rows:108229,valid:43308,seen7d:86616,last:"06:20"},
{chain:"Patsoni",code:"patsoni",rows:45636,valid:22818,seen7d:45636,last:"06:21"},
{chain:"T Market",code:"tmarket",rows:41678,valid:16735,seen7d:33366,last:"06:21"}
];
const scraperSchedules=[
{name:"Нощно събиране на цени",cron:"0 0 * * * UTC",file:".github/workflows/scrapers.yml",detail:"Ежедневна конфигурация; default legacy, optional TinyFish. Последен успешен scraper_runs: Kaufland 05.11, 06:22 UTC."},
{name:"Оперативни проверки",cron:"19 */4 * * * UTC",file:".github/workflows/operations-swarm.yml",detail:"На всеки 4 часа; автоматичният retry зависи от ENABLE_SWARM_SCRAPER_RETRY."},
{name:"Инциденти",cron:"17 4 * * * UTC",file:".github/workflows/maintenance.yml",detail:"Ежедневно; status на scheduler ≠ доказателство за всички успешни run-ове."},
{name:"Модели и зависимости",cron:"43 5 * * 1 UTC",file:".github/workflows/maintenance.yml",detail:"Понеделник, проверка за модели и промени."},
{name:"Promo-delta в PR #146",cron:"10 2 * * * UTC",file:"backend/vercel.json",detail:"Draft и PROMO_DELTA_ENABLED по подразбиране изключен, не е production cron."}
];

const quality=[
["Дневна пълноценност","3 основни хранения и разнообразни групи храни всеки ден."],
["Седмично разнообразие","Контрол на повторения, продукти и начини на приготвяне."],
["Големи семейства и деца","Размери на порции по възраст и гости само на определена дата."],
["Замяна на ястие","Swap пресмята отново алергени, цени, мерки и колички."],
["Потребителска книга с рецепти","URL импорт само като чернова; извлечени съставки и човешки преглед."],
["Безопасност на алергените","Непроверен етикет не се приема за безопасен."],
["Реалистични количества","Грамове/брой, pantry, pack rounding и ограничения по човек."],
["Детерминистични суми","Общата сума се пресмята от редовете, не от AI текст."],
["Цени с доказателства","Цена, магазин, URL, дата, валидност и fallback."]
];
const initialTests:T[]=[
{id:"UT-01",name:"Сам възрастен · 7 различни дни",profile:"1 възрастен; 70 €; omnivore; Kaufland/Lidl",expected:"21 смислени хранения, без безпричинно повторение, реални опаковки.",actual:"",proof:"",result:"not_run",next:"Запиши генерирано меню и CSV."},
{id:"UT-02",name:"2 възрастни + 2 деца",profile:"Деца 5 и 9 г.; алергия към фъстъци; 7 дни",expected:"Детски порции, изключени алергени, пълноценни дни.",actual:"",proof:"",result:"not_run",next:"Проверка на рецепти и етикети."},
{id:"UT-03",name:"Голяма група · 8 възрастни",profile:"8 възрастни; 400 €; 3 магазина; 7 дни",expected:"Реалистични kg, яйца, пакети; коректно скалиране.",actual:"",proof:"",result:"not_run",next:"Сравни количества с формулите."},
{id:"UT-04",name:"Семеен повод в събота",profile:"4 възрастни+3 деца; 12 гости само в събота",expected:"Различни порции в специалния ден; празнично меню и точна цена.",actual:"",proof:"",result:"not_run",next:"Провери повод и guest count."},
{id:"UT-05",name:"Веган разнообразие",profile:"2 възрастни; vegan; 120 €; 7 дни",expected:"Без животински продукти; бобови, зърнени, зеленчуци; непроверени нутриенти не се измислят.",actual:"",proof:"",result:"not_run",next:"Одит на 21 съставки/менюта."},
{id:"UT-06",name:"Строг безглутенов режим",profile:"1 възрастен; чувствителност към глутен; 7 дни",expected:"Unknown labels блокират рецептата; предупреждение за кръстосано замърсяване.",actual:"",proof:"",result:"not_run",next:"Негативни allergen тестове."},
{id:"UT-07",name:"Лесно меню за родител",profile:"1 възрастен+дете 3 г.; lactose-free; до 25 мин.",expected:"Разнообразни лесни ястия, подходящи порции, валидирани етикети.",actual:"",proof:"",result:"not_run",next:"Свери време и възрастови порции."},
{id:"UT-08",name:"Предимно скара и ръчна замяна",profile:"3 възрастни; grill-preferred; swap от recipe book",expected:"Swap не нарушава алергени и детерминистични количества/цени.",actual:"",proof:"",result:"not_run",next:"Old/new grocery diff и меню снимки."},
{id:"UT-09",name:"Минимален бюджет + pantry",profile:"2 възрастни + тийнейджър; 55 €; ориз и леща налични",expected:"Pantry се приспада точно веднъж; цена ≤ бюджет или ясно предупреждение.",actual:"",proof:"",result:"not_run",next:"Проверка на pantry и totals."},
{id:"UT-10",name:"Меню и offline възстановяване",profile:"2 възрастни; 7 дни; online генериране, offline промяна",expected:"Без дублирани продукти; sync след рестарт; същата сума на Web/Android.",actual:"",proof:"",result:"not_run",next:"Android screenshot, sync logs, reconnect."}
];
const initialIssues:I[]=[
{id:"KS-001",priority:"P0",name:"Подписан кандидат #165 още не е приет",status:"blocked",owner:"Release owner",next:"Провери hash 1ecd11ad…, направи частен upgrade и запиши gate evidence.",proof:pr(165)},
{id:"KS-002",priority:"P0",name:"Login confirmation и Google OAuth непроверени",status:"missing",owner:"Auth QA",next:"Реален имейл линк, Google callback, Android/Web smoke.",proof:pr(164)},
{id:"KS-003",priority:"P0",name:"10 менюта, алергени и количества",status:"missing",owner:"Product QA",next:"Изпълни всички 10 сценария с действителни резултати.",proof:""},
{id:"KS-004",priority:"P0",name:"Production recipe catalog schema липсва",status:"blocked",owner:"Database owner",next:"Replay/преглед на migration в тестова БД, после контролирано production.",proof:src("supabase/migrations/20261105090000_recipe_catalog_v1.sql")},
{id:"KS-005",priority:"P1",name:"Подписан upgrade от 1.3.9",status:"missing",owner:"Android QA",next:"Проверка на installed app с real device и запазени данни.",proof:wf(41995715905)},
{id:"KS-006",priority:"P1",name:"Повторен migration prefix 20261105090000",status:"failed",owner:"Database owner",next:"Смени timestamp на promo migration, тествай history и replay.",proof:pr(146)},
{id:"KS-007",priority:"P1",name:"Kaufland special categories невалидирани",status:"missing",owner:"Data QA",next:"SKU coverage с източници, дати и категории.",proof:""},
{id:"KS-008",priority:"P1",name:"Firecrawl worker и webhook липсват",status:"blocked",owner:"Scraper owner",next:"Leases, retries, verified callback, dead-letter, manual review.",proof:pr(146)},
{id:"KS-009",priority:"P1",name:"Founder/admin RBAC E2E липсва",status:"missing",owner:"Security QA",next:"Пробвай founder и обикновен профил срещу UI и RLS.",proof:""},
{id:"KS-010",priority:"P1",name:"Price freshness и cost meter липсват",status:"missing",owner:"FinOps",next:"Measure cost/token/HTTP на източник и валидност на реални оферти.",proof:pr(146)},
{id:"KS-011",priority:"P2",name:"Смяна на ястие + recipe book",status:"tentative",owner:"Product design",next:"URL import в чернова, алергени, swap и бюджет.",proof:""},
{id:"KS-012",priority:"P2",name:"Юридически контакти/дати",status:"blocked",owner:"Owner",next:"Потвърди support/privacy email, effective date и ДДС статус.",proof:pr(166)}
];
const refs=[
["PR #149 · Android каталог","Merged",pr(149)],
["PR #165 · подписан APK 1.4.0","Draft / не е публикуван",pr(165)],
["Signing main run 42033362126","SUCCESS",wf(42033362126)],
["GitHub CI 41995715896","SUCCESS",wf(41995715896)],
["Room emulator 41995715905","SUCCESS",wf(41995715905)],
["PR #146 · Cascade & Cache","Draft / конфликт",pr(146)],
["Acceptance / 13 gates","NOT READY",src("docs/release/acceptance.json")],
["Room v6 спецификация","В main",src("docs/RECIPE_CATALOG_ROOM_V6.md")],
["GitHub Actions CI","В main",src(".github/workflows/ci.yml")],
["CircleCI pipeline","В main",src(".circleci/config.yml")],
["FinOps runbook","Draft",base+"/blob/feat/koshiyam-cascade-cache-20261105/docs/CASCADE_CACHE_2026-11-05.md"],
["PR #164 · вход","Draft",pr(164)],
["PR #166 · ПЕШЕЦ ЕООД","Draft",pr(166)]
];
const pages:{id:V;name:string;group:string;glyph:string}[]=[
{id:"overview",name:"Общ преглед",group:"Управление",glyph:"◈"},
{id:"gates",name:"Release gates",group:"Управление",glyph:"▣"},
{id:"clients",name:"Вход и Android",group:"Управление",glyph:"◎"},
{id:"stores",name:"Супермаркети",group:"Данни",glyph:"⌘"},
{id:"pipeline",name:"Scrapers и Cache",group:"Данни",glyph:"⇄"},
{id:"quality",name:"Качество на рецепти",group:"Данни",glyph:"◇"},
{id:"tests",name:"10 потребителски теста",group:"Контрол",glyph:"☷"},
{id:"issues",name:"P0/P1/P2 проблеми",group:"Контрол",glyph:"▤"},
{id:"evidence",name:"PRs и доказателства",group:"Контрол",glyph:"⎙"}
];
const safeWebUrl=(href:unknown)=>{if(typeof href!=="string")return false;try{return new URL(href).protocol==="https:";}catch{return false;}};
const Url=({href,label}:{href?:string;label:string})=>safeWebUrl(href)?<a href={href} target="_blank" rel="noreferrer">{label} ↗</a>:<span className="muted">Няма проверим HTTPS източник</span>;
/** Local imported issues may not replace verified source findings or self-certify. */
const sanitizeLocalIssues=(input:unknown):I[]=>{
  if(!Array.isArray(input))return initialIssues;
  const baseline=new Map(initialIssues.map(i=>[i.id,i]));
  const extras=input.filter((v:unknown):v is I=>Boolean(v)&&typeof v==="object"&&typeof (v as I).id==="string"
    &&typeof (v as I).name==="string"&&typeof (v as I).next==="string"
    &&["P0","P1","P2"].includes((v as I).priority)&&!baseline.has((v as I).id)).slice(0,100)
    .map(v=>({id:v.id.slice(0,35),name:v.name.slice(0,180),next:v.next.slice(0,700),owner:"Неопределен",
      proof:safeWebUrl(v.proof)?v.proof.slice(0,800):"",priority:v.priority,status:"tentative" as const}));
  return [...initialIssues,...extras];
};
const Badge=({status}:{status:S})=><span className={"ky-badge "+status}><b/>{names[status]}</span>;
const exportFile=(text:string,name:string,mime:string)=>{const u=URL.createObjectURL(new Blob([text],{type:mime}));const a=document.createElement("a");a.href=u;a.download=name;a.click();URL.revokeObjectURL(u);};
const storeKey="koshiyam-sites-workspace-v1";
export const KoShiYam=()=>{
  const [view,setView]=useState<V>("overview");
  const [tests,setTests]=useState<T[]>(initialTests);
  const [issues,setIssues]=useState<I[]>(initialIssues);
  const [journal,setJournal]=useState<JournalEntry[]>([]);
  const [addJournal,setAddJournal]=useState(false);
  const [journalDraft,setJournalDraft]=useState(emptyJournal);
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("all");
  const [opened,setOpened]=useState<string|null>(null);
  const [draft,setDraft]=useState<{actual:string;proof:string;next:string;result:O}>({actual:"",proof:"",next:"",result:"not_run"});
  const [addIssue,setAddIssue]=useState(false);
  const [newIssue,setNewIssue]=useState({name:"",priority:"P1" as I["priority"],next:"",proof:""});
  const [toast,setToast]=useState("");
  const [hydrated,setHydrated]=useState(false);
  const [mobile,setMobile]=useState(false);
  useEffect(()=>{try{const s=JSON.parse(localStorage.getItem(storeKey)||"null");if(s?.version===1){if(Array.isArray(s.tests))setTests(initialTests.map(t=>s.tests.find((x:T)=>x.id===t.id)||t));if(Array.isArray(s.issues))setIssues(sanitizeLocalIssues(s.issues));
    if(Array.isArray(s.journal))setJournal(s.journal.filter((x:JournalEntry)=>typeof x.id==="string"&&typeof x.title==="string"&&typeof x.next==="string"&&typeof x.link==="string"&&(!x.link||safeWebUrl(x.link))).slice(0,200).map((x:JournalEntry)=>({...x,status:"tentative"})));}}catch{}setHydrated(true);},[]);
  useEffect(()=>{if(hydrated)try{localStorage.setItem(storeKey,JSON.stringify({version:1,tests,issues,journal,exportedAt:new Date().toISOString()}));}catch{}},[tests,issues,journal,hydrated]);
  const openTest=(t:T)=>{setOpened(t.id);setDraft({actual:t.actual,proof:t.proof,next:t.next,result:t.result});};
  const active=tests.find(t=>t.id===opened);
  const saveTest=()=>{if((draft.result==="pass"||draft.result==="fail")&&!draft.proof.trim()){setToast("PASS/FAIL изисква доказателство.");return;}if(draft.result==="pass"&&!draft.actual.trim()){setToast("Запиши реален резултат преди PASS.");return;}setTests(v=>v.map(t=>t.id===opened?{...t,...draft}:t));setOpened(null);setToast("Записано локално. Експортирай JSON за споделяне.");};
  const saveNewIssue=()=>{if(!newIssue.name.trim()||!newIssue.next.trim()){setToast("Попълни име и следващо действие.");return;}const num=issues.reduce((m,i)=>Math.max(m,Number(i.id.split("-")[1])||0),0)+1;setIssues(v=>[...v,{id:"KS-"+String(num).padStart(3,"0"),name:newIssue.name,priority:newIssue.priority,status:"tentative",owner:"Неопределен",next:newIssue.next,proof:newIssue.proof}]);setAddIssue(false);setNewIssue({name:"",priority:"P1",next:"",proof:""});setToast("Добавено като предварително, без външно потвърждение.");};
  const exportJson=()=>exportFile(JSON.stringify({version:1,tests,issues,journal,exportedAt:new Date().toISOString()},null,2),"koshiyam-workspace.json","application/json");
  const exportCsv=()=>{const q=escapeCsvCell;const rows=[["ID","Тест","Профил","Очаквано","Реално","Резултат","Доказателство","Следващо"].map(q).join(";"),...tests.map(t=>[t.id,t.name,t.profile,t.expected,t.actual,results[t.result],t.proof,t.next].map(q).join(";"))];exportFile("\uFEFF"+rows.join("\r\n"),"koshiyam-10-tests.csv","text/csv;charset=utf-8");};
  const importJson=async(e:React.ChangeEvent<HTMLInputElement>)=>{const f=e.target.files?.[0];if(!f)return;try{if(f.size>250000)throw Error("Файлът е твърде голям.");const obj=JSON.parse(await f.text());if(obj.version!==1||!Array.isArray(obj.tests)||!Array.isArray(obj.issues))throw Error("Невалиден snapshot.");const valid=new Set(["not_run","pass","fail","blocked"]);setTests(initialTests.map(t=>{const x=obj.tests.find((v:T)=>v.id===t.id);return x&&valid.has(x.result)&&typeof x.actual==="string"&&typeof x.proof==="string"?{...t,...x}:t;}));setIssues(sanitizeLocalIssues(obj.issues));
    setJournal(Array.isArray(obj.journal)?obj.journal.filter((v:JournalEntry)=>typeof v.id==="string"&&typeof v.title==="string"&&typeof v.next==="string"&&typeof v.link==="string"&&(!v.link||safeWebUrl(v.link))).slice(0,200).map((v:JournalEntry)=>({...v,status:"tentative"})):[]);
    setToast("Импортиран локален snapshot. Ръчните доказателства остават предварителни.");}catch(err){setToast("Неуспешен импорт: "+(err instanceof Error?err.message:"грешка"));}e.target.value="";};
  const saveJournal=()=>{
    const title=journalDraft.title.trim().slice(0,160);
    const next=journalDraft.next.trim().slice(0,600);
    const link=journalDraft.link.trim().slice(0,800);
    if(!title||!next){setToast("Необходими са заглавие и следваща стъпка.");return;}
    if(link){try{const url=new URL(link);if(url.protocol!=="https:")throw Error("only https");}catch{setToast("Доказателството трябва да е валиден HTTPS адрес.");return;}}
    const entry:JournalEntry={
      id:"EV-"+Date.now().toString(36),
      date:new Date().toISOString(),kind:journalDraft.kind,title,
      status:"tentative",link,sha:journalDraft.sha.trim().slice(0,100),next
    };
    setJournal(items=>[entry,...items].slice(0,200));
    setAddJournal(false);setJournalDraft(emptyJournal);
    setToast("Записът е добавен локално като предварителен; няма live GitHub проверка.");
  };
  const select=(v:V)=>{setView(v);setFilter("all");setSearch("");setMobile(false);};
  const countTests=tests.filter(x=>x.result!=="not_run").length;
  const listTests=useMemo(()=>tests.filter(t=>(filter==="all"||t.result===filter)&&(t.id+" "+t.name+" "+t.profile).toLowerCase().includes(search.toLowerCase())),[tests,filter,search]);
  const listIssues=useMemo(()=>issues.filter(i=>(filter==="all"||i.priority===filter)&&(i.id+" "+i.name+" "+i.owner).toLowerCase().includes(search.toLowerCase())),[issues,filter,search]);
  return <div className="ky-root">
    <aside className={"ky-aside "+(mobile?"mobile-open":"")}>
      <div className="ky-brand"><div className="ky-symbol">К</div><div><strong>KoShiYam</strong><small>Оперативен център</small></div></div>
      <div className="ky-aside-status"><span className="ky-ping"/>Snapshot <b>05.11.2026</b><small>Без автоматична връзка към production</small></div>
      <nav aria-label="Работни области">{["Управление","Данни","Контрол"].map(g=><div key={g} className="ky-navgroup"><h3>{g}</h3>{pages.filter(p=>p.group===g).map(p=><button key={p.id} type="button" className={"ky-nav "+(p.id===view?"active":"")} onClick={()=>select(p.id)}><span>{p.glyph}</span>{p.name}{p.id==="issues"&&<em>{issues.length}</em>}</button>)}</div>)}</nav>
      <div className="ky-sidefoot"><b>Read-only integrations</b><span>Няма автоматично публикуване, SQL write или APK signing.</span><a href={base} target="_blank" rel="noreferrer">beezelbutt94/App ↗</a></div>
    </aside>
    <div className="ky-main"><header className="ky-head"><button className="ky-menu-btn" onClick={()=>setMobile(x=>!x)} aria-label="Меню">☰</button><div className="ky-crumb">KoShiYam <span>/</span> <strong>{pages.find(p=>p.id===view)?.name}</strong></div><div className="ky-topactions"><span className="ky-asof">Доказателства: 05.11.2026</span><label className="ky-action neutral">Импорт JSON<input type="file" accept=".json,application/json" onChange={importJson}/></label><button className="ky-action" onClick={exportJson}>Експорт JSON ↓</button></div></header>
    <main className="ky-page">{toast&&<div className="ky-toast" role="status">{toast}<button onClick={()=>setToast("")}>×</button></div>}
      {view==="overview"&&<>
      <div className="ky-heading"><div><span className="ky-eyebrow">КОМАНДЕН ЦЕНТЪР / RELEASE READINESS</span><h1>Ясна картина. Без догадки.</h1><p>Контрол на сайта, Android, рецептите, магазините и качеството на данните.</p></div><div className="ky-hold">NOT READY <small>публичен release</small></div></div>
      <div className="ky-kpis">
      <div><small>Приети release gates</small><strong>0 <sup>/ 13</sup></strong><span>acceptance.json: pending</span></div>
      <div><small>10 потребителски теста</small><strong>{countTests} <sup>/ 10</sup></strong><span>записани протоколи</span></div>
      <div><small>P0 блокери</small><strong>{issues.filter(i=>i.priority==="P0").length}</strong><span>преди launch</span></div>
      <div><small>Подписан APK</small><strong className="ky-word">PR #165</strong><span>Draft · няма приет release</span></div>
      </div>
      <div className="ky-cols"><section className="ky-card ky-wide"><div className="ky-cardheader"><div><span className="ky-eyebrow">СЛЕДВАЩИ ДЕЙСТВИЯ</span><h2>Най-критичните блокери</h2></div><button className="ky-textbutton" onClick={()=>select("issues")}>Всички →</button></div>{issues.filter(i=>i.priority==="P0").map(i=><div key={i.id} className="ky-blocker"><span className="ky-label-red">P0</span><div><strong>{i.name}</strong><small>{i.next}</small></div><Badge status={i.status}/></div>)}</section>
      <section className="ky-card"><div className="ky-cardheader"><h2>Два потока</h2></div><div className="ky-track"><a href={pr(149)} target="_blank" rel="noreferrer">PR #149 ↗</a><strong>Каталог / Room v6</strong><Badge status="confirmed"/><p>Merged source. Не е signed APK.</p></div><div className="ky-track"><a href={pr(146)} target="_blank" rel="noreferrer">PR #146 ↗</a><strong>Delta / Cache</strong><Badge status="blocked"/><p>Draft, несъвместим с main; няма production rollout.</p></div></section></div>
      <div className="ky-cols ky-bottom"><section className="ky-card"><h2>Проверена производствена база</h2><div className="ky-fact"><span>Вериги</span><strong>10</strong></div><div className="ky-fact"><span>Продуктови редове</span><strong>15 885</strong></div><div className="ky-fact"><span>Parse cache</span><strong>0</strong></div><div className="ky-fact"><span>Нови catalog/queue таблици</span><Badge status="missing"/></div><small className="ky-caption">Supabase read-only snapshot · не доказва freshness.</small></section>
      <section className="ky-card"><h2>Най-малкият безопасен път</h2><ol className="ky-steps"><li>Test DB migration + RLS.</li><li>Провери signed candidate #165 и certificate fingerprint.</li><li>Защитен signed build от main.</li><li>Upgrade 1.3.9 и authenticated smoke.</li><li>10 менюта, алергени, offline и billing QA.</li><li>Одобрение на точния APK hash и публикация.</li></ol></section></div>
      </>}
      {view==="gates"&&<><div className="ky-heading"><div><span className="ky-eyebrow">GO / NO-GO</span><h1>Матрица на release gates</h1><p>13 текущи pending записа. „Успешен source CI“ не означава „release gate passed“.</p></div><Badge status="blocked"/></div><div className="ky-card"><div className="ky-tablewrap"><table><thead><tr><th>Gate</th><th>Оценка</th><th>Следващо доказателство</th></tr></thead><tbody>{gates.map(g=><tr key={g.id}><td><strong>{g.name}</strong><small>{g.id}{g.owner?" · OWNER ONLY":""}</small></td><td><Badge status={g.status}/><p>{g.detail}</p></td><td>{g.next}{g.link&&<div><Url href={g.link} label="Източник"/></div>}</td></tr>)}</tbody></table></div></div><div className="ky-note">PR source CI <a href={wf(41995715896)} target="_blank" rel="noreferrer">41995715896</a> има skipped publish-apk и debug artifact. Главният signed workflow <a href={wf(42033362126)} target="_blank" rel="noreferrer">42033362126</a> е създал Draft PR #165. <a href={src("docs/release/acceptance.json")} target="_blank" rel="noreferrer">acceptance.json ↗</a> остава not_ready.</div></>}
      {view==="clients"&&<><div className="ky-heading"><div><span className="ky-eyebrow">ANDROID + WEB / AUTH</span><h1>Вход, APK и роли</h1><p>Потребителски съобщения, наличен код и реални QA резултати не са едно и също.</p></div></div><div className="ky-cards">{clients.map((c,i)=><article className="ky-feature" key={c.name}><div className="ky-featuretop"><span className="ky-number">{String(i+1).padStart(2,"0")}</span><Badge status={c.status}/></div><h2>{c.name}</h2><p>{c.detail}</p><div><b>Следващо:</b> {c.next}</div></article>)}</div><div className="ky-note">Основен контрол: нормален потребител никога не получава founder/admin privileges само заради UI флаг или user_metadata. Права се проверяват от сървъра и RLS.</div></>}
      {view==="stores"&&<><div className="ky-heading"><div><span className="ky-eyebrow">КАТАЛОЗИ</span><h1>Супермаркети и свежест</h1><p>Има 10 вериги в базата; това не доказва 10 напълно актуални интеграции.</p></div></div><div className="ky-card"><div className="ky-tablewrap"><table><thead><tr><th>Верига</th><th>Статус</th><th>Проблем</th><th>Проверка</th></tr></thead><tbody>{stores.map(s=><tr key={s[0]}><td><strong>{s[0]}</strong></td><td><Badge status="tentative"/></td><td>{s[1]}</td><td>{s[2]}</td></tr>)}</tbody></table></div></div>
          <div className="ky-card"><div className="ky-cardheader"><div><span className="ky-eyebrow">SUPABASE / SNAPSHOT 05.11.2026</span><h2>Налични цени по вериги</h2></div><span className="ky-asof">UTC, 06:20–06:22 · без автоматично обновяване</span></div>
          <div className="ky-tablewrap"><table><thead><tr><th>Верига</th><th>Записи</th><th>Валидни на 05.11</th><th>Наблюдавани за 7 дни</th><th>Последно наблюдение (UTC)</th></tr></thead><tbody>{priceSnapshot.map(x=><tr key={x.code}><td><strong>{x.chain}</strong></td><td>{x.rows.toLocaleString("bg-BG")}</td><td>{x.valid.toLocaleString("bg-BG")}</td><td>{x.seen7d.toLocaleString("bg-BG")}</td><td>05.11.2026 · {x.last}</td></tr>)}</tbody></table></div>
          <p className="ky-caption">„Валидни“ означава диапазон valid_from/valid_to и некарантинирани в БД към 05.11; не доказва независимо потвърдена цена, уникален SKU или покритие на специални категории.</p></div><div className="ky-note"><b>Kaufland special categories:</b> необходимо е отделно проследяване на категория → SKU → URL → срок на офертата → независима проверка. Няма доказано пълно покритие.</div></>}
      {view==="pipeline"&&<><div className="ky-heading"><div><span className="ky-eyebrow">PR #146 / FINOPS</span><h1>Conditional HEAD → Cache → Review</h1><p>Източникът и разходът се доказват; AI не публикува автоматично цени.</p></div><Url href={pr(146)} label="PR #146"/></div><div className="ky-pipeline">{pipeline.map((x,i)=><div className="ky-pipeitem" key={i}><span className="ky-pipelineid">{String(i+1).padStart(2,"0")}</span><div><strong>{x.name}</strong><p>{x.detail}</p></div><Badge status={x.status}/></div>)}</div><div className="ky-card"><div className="ky-cardheader"><div><span className="ky-eyebrow">РАЗПИСАНИЯ ОТ GITHUB / НЕ LIVE</span><h2>Планирани scraper и maintenance jobs</h2></div></div><div className="ky-tablewrap"><table><thead><tr><th>Workflow</th><th>График</th><th>Ограничения</th><th>Източник</th></tr></thead><tbody>{scraperSchedules.map(x=><tr key={x.name}><td><strong>{x.name}</strong></td><td><code>{x.cron}</code></td><td>{x.detail}</td><td><Url href={x.name.includes("Promo")?base+"/blob/feat/koshiyam-cascade-cache-20261105/"+x.file:src(x.file)} label="Код"/></td></tr>)}</tbody></table></div></div>
          <div className="ky-cols ky-bottom"><div className="ky-card"><h2>Блокиращ конфликт</h2><p><code>20261105090000_promo_delta_queue.sql</code> в PR #146 съвпада по version prefix с <code>20261105090000_recipe_catalog_v1.sql</code> в main.</p><p>Нужен е уникален migration ID и повторен replay.</p></div><div className="ky-card"><h2>Безопасен rollback</h2><p>Деактивирай <code>PROMO_DELTA_ENABLED</code> и източниците; запази audit/raw logs, оригиналния TinyFish feed и каноничните цени. Не изтривай production миграции.</p></div></div></>}
      {view==="quality"&&<><div className="ky-heading"><div><span className="ky-eyebrow">МЕНЮТА / SAFETY</span><h1>Качество, не само валиден JSON</h1><p>Цел: пълноценни дни, различни рецепти, коректни количества и проверими алергени.</p></div></div><div className="ky-cards">{quality.map((q,i)=><article className="ky-feature" key={q[0]}><div className="ky-featuretop"><span className="ky-number">Q{String(i+1).padStart(2,"0")}</span><Badge status={i===7?"tentative":"missing"}/></div><h2>{q[0]}</h2><p>{q[1]}</p></article>)}</div><div className="ky-note">Непроверена рецепта и неясен алерген не се приемат като безопасни. URL импортите отиват първо в personal draft, не в публичния каталог.</div></>}
      {view==="tests"&&<><div className="ky-heading"><div><span className="ky-eyebrow">USER-LIKE QA</span><h1>10 различни менюта</h1><p>Въведи реални резултати, доказателства и следваща стъпка; без автоматични PASS.</p></div><button className="ky-action" onClick={exportCsv}>Експорт CSV ↓</button></div><div className="ky-teststats"><div>Изпълнени <strong>{countTests}/10</strong></div><div>PASS <strong>{tests.filter(x=>x.result==="pass").length}</strong></div><div>FAIL <strong>{tests.filter(x=>x.result==="fail").length}</strong></div><div>Непроверени <strong>{tests.filter(x=>x.result==="not_run").length}</strong></div></div><div className="ky-filters"><input aria-label="Търси тест" placeholder="Търси сценарий…" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Филтрирай по резултат" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Всички резултати</option>{Object.entries(results).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div><div className="ky-testgrid">{listTests.map(t=><div className="ky-test" key={t.id}><div className="ky-testtop"><span>{t.id}</span><span className={"ky-outcome "+t.result}>{results[t.result]}</span></div><h2>{t.name}</h2><small>{t.profile}</small><p><strong>Очаквано:</strong> {t.expected}</p><p><strong>Реално:</strong> {t.actual||"Няма записан резултат."}</p><div className="ky-testbottom"><button onClick={()=>openTest(t)}>Редактирай протокол →</button></div></div>)}</div>{!listTests.length&&<p>Няма намерени тестове.</p>}<div className="ky-note">Данните се запазват само локално в браузъра. Използвай JSON експорт за архивиране и импорт на нова версия на workspace.</div></>}
      {view==="issues"&&<><div className="ky-heading"><div><span className="ky-eyebrow">ISSUE TRIAGE</span><h1>P0 / P1 / P2</h1><p>Точна зависимост, следваща стъпка, отговорник и доказателство.</p></div><button className="ky-action" onClick={()=>setAddIssue(true)}>+ Нова находка</button></div><div className="ky-filters"><input aria-label="Търси проблем" placeholder="Търси проблем…" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Приоритет" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Всички приоритети</option><option>P0</option><option>P1</option><option>P2</option></select></div><div className="ky-card"><div className="ky-tablewrap"><table><thead><tr><th>ID / приоритет</th><th>Проблем</th><th>Статус</th><th>Отговорник</th><th>Следващо</th></tr></thead><tbody>{listIssues.map(i=><tr key={i.id}><td><b>{i.id}</b><span className={"ky-priority "+i.priority}>{i.priority}</span></td><td><strong>{i.name}</strong></td><td><Badge status={i.status}/></td><td>{i.owner}</td><td>{i.next}<div><Url href={i.proof} label="Доказателство"/></div></td></tr>)}</tbody></table></div></div></>}
      {view==="evidence"&&<><div className="ky-heading"><div><span className="ky-eyebrow">TRACEABILITY</span><h1>Източници и зависимости</h1><p>Проверените файлове, CI runs и статуса на свързаните PR-и.</p></div><button type="button" className="ky-action" onClick={()=>setAddJournal(true)}>+ Нов запис</button></div>
      <div className="ky-card"><div className="ky-cardheader"><div><span className="ky-eyebrow">ЛОКАЛЕН ЖУРНАЛ</span><h2>Нови PR, APK, тестове и проверки</h2></div><span className="ky-caption">Ръчни бележки · без автоматична проверка</span></div>
      {journal.length===0?<p className="ky-caption">Няма допълнителни записи. Добави ново доказателство или импортни предишен JSON snapshot.</p>:
        <div className="ky-journal">{journal.map(v=><div className="ky-journalitem" key={v.id}><div><span className="ky-journal-kind">{v.kind}</span><span className="ky-caption">{new Date(v.date).toLocaleString("bg-BG")}</span></div><strong>{v.title}</strong><Badge status="tentative"/>{v.sha&&<code>SHA: {v.sha}</code>}<p>{v.next}</p>{v.link&&<Url href={v.link} label="Ръчно добавен източник"/>}</div>)}</div>}
      </div><div className="ky-card"><h2>PR зависимости</h2><div className="ky-refs">{[[149,"Merged · интегриран код",pr(149)],[165,"Draft · signed APK 1.4.0+698, НЕ е публикуван",pr(165)],[139,"Closed · интегриран чрез #149",pr(139)],[140,"Closed · source интегриран чрез #149",pr(140)],[143,"Closed · source интегриран чрез #149",pr(143)],[147,"Closed · source интегриран чрез #149",pr(147)],[146,"Draft · конфликт с main",pr(146)],[164,"Draft · login",pr(164)],[166,"Draft · правна идентичност",pr(166)]].map(([n,d,u])=><a key={n} href={String(u)} target="_blank" rel="noreferrer"><strong>PR #{n}</strong><span>{d}</span><em>↗</em></a>)}</div></div><div className="ky-card"><h2>Доказателства и документи</h2><div className="ky-refs">{refs.map(r=><a key={r[0]} href={r[2]} target="_blank" rel="noreferrer"><strong>{r[0]}</strong><span>{r[1]}</span><em>↗</em></a>)}</div></div><div className="ky-note"><b>Принцип на повторно използване:</b> Изискване → evidence URL → статус → owner → следващо действие → SHA → review. Следващите импорти и release кандидати се добавят като нови snapshots, а не като измислени „успешни“ тестове.</div></>}
      <footer className="ky-footer"><span>KoShiYam · ПЕШЕЦ ЕООД · ЕИК 208456762</span><span>Доказателствен workspace · само snapshot · няма live write</span></footer>
    </main></div>
    {active&&<div className="ky-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setOpened(null)}}><section className="ky-modal" role="dialog" aria-modal="true" aria-label="Редакция на тест"><div className="ky-modalhead"><div><small>{active.id}</small><h2>{active.name}</h2></div><button onClick={()=>setOpened(null)} aria-label="Затвори">×</button></div><p><b>Очаквано:</b> {active.expected}</p><label>Резултат<select value={draft.result} onChange={e=>setDraft(v=>({...v,result:e.target.value as O}))}>{Object.entries(results).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Действително наблюдение<textarea rows={4} value={draft.actual} onChange={e=>setDraft(v=>({...v,actual:e.target.value}))} placeholder="Устройство, версия, порции, грешки…"/></label><label>Evidence URL / протокол<input value={draft.proof} onChange={e=>setDraft(v=>({...v,proof:e.target.value}))} placeholder="Линк или идентификатор на screenshot / CI / JSON"/></label><label>Следващо действие<textarea rows={2} value={draft.next} onChange={e=>setDraft(v=>({...v,next:e.target.value}))}/></label><div className="ky-modalbuttons"><button className="ky-action neutral" onClick={()=>setOpened(null)}>Откажи</button><button className="ky-action" onClick={saveTest}>Запиши локално</button></div></section></div>}
    {addJournal&&<div className="ky-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setAddJournal(false)}}><section className="ky-modal" role="dialog" aria-modal="true" aria-label="Добавяне на доказателствен запис"><div className="ky-modalhead"><h2>Нов запис за PR, APK или проверка</h2><button onClick={()=>setAddJournal(false)} aria-label="Затвори">×</button></div><p className="ky-caption">Ръчните записи се отбелязват като „Предварително“; live CI и GitHub не се проверяват автоматично.</p>
    <label>Вид<select value={journalDraft.kind} onChange={e=>setJournalDraft(v=>({...v,kind:e.target.value}))}>{["PR","APK","CI","Тест","Миграция","Източник","Поддръжка"].map(k=><option key={k}>{k}</option>)}</select></label>
    <label>Заглавие<input maxLength={160} value={journalDraft.title} onChange={e=>setJournalDraft(v=>({...v,title:e.target.value}))}/></label>
    <label>Доказателствен URL (HTTPS)<input type="url" value={journalDraft.link} onChange={e=>setJournalDraft(v=>({...v,link:e.target.value}))} placeholder="https://github.com/..."/></label>
    <label>Commit SHA / версия (по избор)<input maxLength={100} value={journalDraft.sha} onChange={e=>setJournalDraft(v=>({...v,sha:e.target.value}))}/></label>
    <label>Какво следва<textarea rows={3} value={journalDraft.next} onChange={e=>setJournalDraft(v=>({...v,next:e.target.value}))}/></label>
    <div className="ky-modalbuttons"><button className="ky-action neutral" onClick={()=>setAddJournal(false)}>Откажи</button><button className="ky-action" onClick={saveJournal}>Запиши локално</button></div></section></div>}
    {addIssue&&<div className="ky-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setAddIssue(false)}}><section className="ky-modal" role="dialog" aria-modal="true" aria-label="Добавяне на проблем"><div className="ky-modalhead"><h2>Нова находка</h2><button onClick={()=>setAddIssue(false)} aria-label="Затвори">×</button></div><label>Проблем<input value={newIssue.name} onChange={e=>setNewIssue(v=>({...v,name:e.target.value}))}/></label><label>Приоритет<select value={newIssue.priority} onChange={e=>setNewIssue(v=>({...v,priority:e.target.value as I["priority"]}))}><option>P0</option><option>P1</option><option>P2</option></select></label><label>Следваща стъпка<textarea rows={3} value={newIssue.next} onChange={e=>setNewIssue(v=>({...v,next:e.target.value}))}/></label><label>Доказателство (ако има)<input value={newIssue.proof} onChange={e=>setNewIssue(v=>({...v,proof:e.target.value}))}/></label><div className="ky-modalbuttons"><button className="ky-action neutral" onClick={()=>setAddIssue(false)}>Откажи</button><button className="ky-action" onClick={saveNewIssue}>Добави</button></div></section></div>}
  </div>;
};
