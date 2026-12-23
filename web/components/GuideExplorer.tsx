"use client";
import {useMemo,useState} from "react";
import Link from "next/link";
import {KoIcon,type IconName} from "./KoIcon";
type Category="all"|"planning"|"shopping"|"cooking"|"storage";
type Guide={title:string;category:Exclude<Category,"all">;icon:IconName;summary:string;steps:string[];link:string;linkText:string};
const BG_GUIDES:Guide[]=[
 {category:"planning",icon:"calendar",title:"Планирай храненията за цялото семейство",summary:"Започни с броя възрастни и деца, периода и ястията, които действително ще приготвиш.",steps:["Прегледай храненията ден по ден.","Провери порциите и дали менюто се повтаря прекалено често.","Преди покупка прегледай обединените количества."],link:"/app",linkText:"Към седмичното меню"},
 {category:"shopping",icon:"basket",title:"Пазарувай по реално необходимите количества",summary:"Списъкът събира продуктите от всички рецепти. Гледай количествата и мерните единици, преди да купиш.",steps:["Сравни нужното количество с опаковката, която взимаш.","Отбележи продуктите, които вече имаш.","При съмнително голямо число провери рецептата и не купувай автоматично."],link:"/app#shopping-list",linkText:"Към списъка"},
 {category:"planning",icon:"users",title:"Нагласи менюто по вкуса на домакинството",summary:"Менюто предпочита ястия с любимите ви продукти и не включва тези, които не искате.",steps:["Добави любимите продукти на домакинството.","Запиши продуктите, които да не включваме.","Смени ястие, което не ти допада, с друго за същото хранене."],link:"/app/preferences",linkText:"Към настройките на менюто"},
 {category:"cooking",icon:"chef",title:"Подготви продуктите преди готвене",summary:"Кратката подготовка намалява пропуските и прави рецептата по-лесна за следване.",steps:["Прочети стъпките от начало до край.","Отмери посочените съставки и направи необходимите замени.","Спазвай хигиена и отделяй суровото месо от готовата храна."],link:"/app",linkText:"Виж рецепти"},
 {category:"storage",icon:"leaf",title:"Използвай първо продуктите с кратък срок",summary:"Планирай ястията около това, което вече имаш, за да изхвърляш по-малко.",steps:["Прегледай хладилника, фризера и шкафа.","Подреди продуктите по срок на годност.","Следвай указанията за съхранение на опаковката."],link:"/blog?section=food",linkText:"Познай храната"},
 {category:"planning",icon:"shield",title:"Алергени: проверявай всяка съставка",summary:"Автоматичното предупреждение не замества проверката на етикета и риска от кръстосано замърсяване.",steps:["Запиши хранителните ограничения на всички членове на домакинството.","Прегледай съставките на всяка рецепта.","В магазина провери етикета, включително предупредителните надписи."],link:"/disclaimer",linkText:"Виж здравното предупреждение"},
 {category:"cooking",icon:"book",title:"Запазвай рецептите, които харесваш",summary:"Създай лична чернова и пази оригиналния източник. Непроверена рецепта не влиза автоматично в менюто.",steps:["Добави заглавие и линк към оригинала.","Попълни съставки и стъпки, когато ги имаш.","Провери мерните единици и алергените преди готвене."],link:"/app/recipes",linkText:"Моята книга с рецепти"},
 {category:"storage",icon:"clock",title:"Приготви веднъж, използвай разумно",summary:"Съобразявай оставащите порции с указанията за безопасно съхранение на съответното ястие.",steps:["Охлади готовото ястие своевременно според правилата за безопасност.","Означи кога е приготвено.","Не използвай храна със съмнително съхранение."],link:"/app",linkText:"Към моето табло"}
];
const EN_GUIDES:Guide[]=[
 {category:"planning",icon:"calendar",title:"Plan meals for the whole family",summary:"Start with the number of adults and children, the days to cover and the meals you will actually cook.",steps:["Look through the meals for each day.","Check the portion sizes and how often the same dish appears.","Review the combined ingredient quantities before you shop."],link:"/app",linkText:"Open the weekly meal plan"},
 {category:"shopping",icon:"basket",title:"Buy the quantities you need",summary:"The list adds up the ingredients from every recipe. Check the amounts and units before you buy.",steps:["Check how much you need against the amount in one pack.","Tick off anything you already have.","If a quantity looks unusually large, check the recipe before buying."],link:"/app#shopping-list",linkText:"Open the shopping list"},
 {category:"planning",icon:"users",title:"Tune the menu to your household's taste",summary:"The menu prefers dishes with your favourite foods and leaves out the ones you do not want.",steps:["Add your household's favourite foods.","List the foods to leave out.","Swap a dish you do not fancy for another one for the same meal."],link:"/app/preferences",linkText:"Open menu settings"},
 {category:"cooking",icon:"chef",title:"Get ingredients ready before cooking",summary:"A few minutes of preparation make it easier to follow a recipe and spot missing ingredients.",steps:["Read the steps from beginning to end.","Measure the ingredients and decide on any substitutions.","Keep raw meat separate from ready-to-eat food."],link:"/app",linkText:"Find recipes"},
 {category:"storage",icon:"leaf",title:"Use items with the shortest shelf life first",summary:"Plan meals around the food you already have so that less goes to waste.",steps:["Check your fridge, freezer and cupboard.","Put items with the earliest dates where you can see them.","Follow the storage instructions on the packaging."],link:"/en/blog?section=food",linkText:"Know your food"},
 {category:"planning",icon:"shield",title:"Check every ingredient for allergens",summary:"Always read the label and consider possible cross-contact, even when the planner shows no warning.",steps:["Record dietary restrictions for each person in the household.","Review the ingredients in each recipe.","Read the label in the store, including any precautionary allergen warnings."],link:"/en/disclaimer",linkText:"Read the health and allergy notice"},
 {category:"cooking",icon:"book",title:"Save the recipes you want to make again",summary:"Create a personal draft and keep the original source. Unverified recipes stay out of automatic menu planning.",steps:["Add a title and a link to the original recipe.","Enter the ingredients and method when available.","Check quantities, units and allergens before cooking."],link:"/app/recipes",linkText:"Open my recipe book"},
 {category:"storage",icon:"clock",title:"Plan how to use leftovers",summary:"When you cook extra portions, follow the safe storage guidance for that dish.",steps:["Cool cooked food promptly according to food safety guidance.","Label it with the date it was prepared.","Discard food if you are unsure it was stored safely."],link:"/app",linkText:"Go to my dashboard"}
];
const TEXT={
 bg:{placeholder:"Търси съвети, идеи и техники…",label:"Търси в ръководствата",filters:"Филтри по тема",empty:"Няма резултати. Опитай различна дума или избери „Всички“.",all:"Всички",planning:"Планиране",shopping:"Пазаруване",cooking:"Готвене",storage:"Съхранение"},
 en:{placeholder:"Search for meal planning and cooking tips…",label:"Search guides",filters:"Filter guides by topic",empty:"No guides found. Try another word or choose All.",all:"All",planning:"Planning",shopping:"Shopping",cooking:"Cooking",storage:"Storage"}
};
const tabs:Category[]=["all","planning","shopping","cooking","storage"];
export function GuideExplorer({lang="bg"}:{lang?:"bg"|"en"}={}){
 const guides=lang==="en"?EN_GUIDES:BG_GUIDES,t=TEXT[lang];
 const [cat,setCat]=useState<Category>("all"),[query,setQuery]=useState("");
 const list=useMemo(()=>guides.filter(x=>(cat==="all"||x.category===cat)&&(x.title+" "+x.summary+" "+x.steps.join(" ")).toLocaleLowerCase(lang).includes(query.trim().toLocaleLowerCase(lang))),[cat,query,guides,lang]);
 return <>
 <label className="ks-search"><KoIcon name="search" size={19}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.placeholder} aria-label={t.label}/></label>
 <div className="ks-guide-tags" aria-label={t.filters}>{tabs.map(id=><button type="button" key={id} aria-pressed={cat===id} onClick={()=>setCat(id)}>{t[id]}</button>)}</div>
 <div className="ks-guide-grid">{list.map((item,i)=><article className="ks-guide-card" key={item.title}>
 <span className={"ks-feature-icon ks-tone-"+(i%6)}><KoIcon name={item.icon} size={23}/></span><h2>{item.title}</h2><p>{item.summary}</p><ol>{item.steps.map(step=><li key={step}>{step}</li>)}</ol>
 <Link href={item.link}>{item.linkText} →</Link></article>)}</div>
 {list.length===0&&<p role="status" className="card">{t.empty}</p>}
 </>;
}
