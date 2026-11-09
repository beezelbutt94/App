"use client";
import {useMemo,useState} from "react";
import Link from "next/link";
import {KoIcon,type IconName} from "./KoIcon";
type Category="all"|"planning"|"shopping"|"cooking"|"storage";
type Guide={title:string;category:Exclude<Category,"all">;icon:IconName;summary:string;steps:string[];link:string;linkText:string};
const GUIDES:Guide[]=[
 {category:"planning",icon:"calendar",title:"Планирай храненията за цялото семейство",summary:"Започни с броя възрастни и деца, периода и ястията, които действително ще приготвиш.",steps:["Прегледай храненията ден по ден.","Провери порциите и дали менюто се повтаря прекалено често.","Преди покупка прегледай обединените количества."],link:"/app",linkText:"Към седмичното меню"},
 {category:"shopping",icon:"basket",title:"Пазарувай по реално необходимите количества",summary:"Гледай единиците, размера на опаковката и броя пакети, а не само общата цена.",steps:["Сравни нужното количество с опаковката.","Отбележи продуктите, които вече имаш.","При съмнително голямо число провери рецептата и не купувай автоматично."],link:"/app#shopping-list",linkText:"Към списъка"},
 {category:"shopping",icon:"store",title:"Избери подходящите магазини",summary:"Три удобни магазина често са по-практични от обиколка на всички вериги.",steps:["Избери предпочитани обекти според адреса си.","Провери дали офертата важи за конкретния магазин.","Вземи предвид транспорта и времето."],link:"/app/preferences",linkText:"Моите магазини"},
 {category:"cooking",icon:"chef",title:"Подготви продуктите преди готвене",summary:"Кратката подготовка намалява пропуските и прави рецептата по-лесна за следване.",steps:["Прочети стъпките от начало до край.","Отмери посочените съставки и направи необходимите замени.","Спазвай хигиена и отделяй суровото месо от готовата храна."],link:"/app",linkText:"Виж рецепти"},
 {category:"storage",icon:"leaf",title:"Използвай първо продуктите с кратък срок",summary:"Планирай ястията около това, което вече имаш, за да изхвърляш по-малко.",steps:["Прегледай наличностите у дома.","Подреди продуктите по срок на годност.","Следвай указанията за съхранение на опаковката."],link:"/app/preferences",linkText:"Наличности у дома"},
 {category:"planning",icon:"shield",title:"Алергени: проверявай всяка съставка",summary:"Автоматичното предупреждение не замества проверката на етикета и риска от кръстосано замърсяване.",steps:["Запиши хранителните ограничения на всички членове на домакинството.","Прегледай съставките на всяка рецепта.","В магазина провери етикета, включително предупредителните надписи."],link:"/disclaimer",linkText:"Виж здравното предупреждение"},
 {category:"cooking",icon:"book",title:"Запазвай рецептите, които харесваш",summary:"Създай лична чернова и пази оригиналния източник. Непроверена рецепта не влиза автоматично в менюто.",steps:["Добави заглавие и линк към оригинала.","Попълни съставки и стъпки, когато ги имаш.","Провери мерните единици и алергените преди готвене."],link:"/app/recipes",linkText:"Моята книга с рецепти"},
 {category:"storage",icon:"clock",title:"Приготви веднъж, използвай разумно",summary:"Съобразявай оставащите порции с указанията за безопасно съхранение на съответното ястие.",steps:["Охлади готовото ястие своевременно според правилата за безопасност.","Означи кога е приготвено.","Не използвай храна със съмнително съхранение."],link:"/app",linkText:"Към моето табло"}
];
const TABS:{value:Category;label:string}[]=[{value:"all",label:"Всички"},{value:"planning",label:"Планиране"},{value:"shopping",label:"Пазаруване"},{value:"cooking",label:"Готвене"},{value:"storage",label:"Съхранение"}];
export function GuideExplorer(){
 const [cat,setCat]=useState<Category>("all"),[query,setQuery]=useState("");
 const list=useMemo(()=>GUIDES.filter(x=>(cat==="all"||x.category===cat)&&(x.title+" "+x.summary+" "+x.steps.join(" ")).toLocaleLowerCase("bg-BG").includes(query.trim().toLocaleLowerCase("bg-BG"))),[cat,query]);
 return <>
 <label className="ks-search"><KoIcon name="search" size={19}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Търси съвети, идеи и техники…" aria-label="Търси в ръководствата"/></label>
 <div className="ks-guide-tags" aria-label="Филтри по тема">{TABS.map(t=><button type="button" key={t.value} aria-pressed={cat===t.value} onClick={()=>setCat(t.value)}>{t.label}</button>)}</div>
 <div className="ks-guide-grid">{list.map((item,i)=><article className="ks-guide-card" key={item.title}>
 <span className={"ks-feature-icon ks-tone-"+(i%6)}><KoIcon name={item.icon} size={23}/></span><h2>{item.title}</h2><p>{item.summary}</p><ol>{item.steps.map(step=><li key={step}>{step}</li>)}</ol>
 <Link href={item.link}>{item.linkText} →</Link></article>)}</div>
 {list.length===0&&<p role="status" className="card">Няма резултати. Опитай различна дума или избери „Всички“.</p>}
 </>;
}
