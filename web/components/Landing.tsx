import type {Lang} from "@/lib/legal";
import {GettingStarted} from "./GettingStarted";
import {legalHref} from "./SiteShell";
import {AuthNav} from "./AuthNav";
import {KoIcon,type IconName} from "./KoIcon";

const WORDS={
 bg:{
  eyebrow:"МЕНЮ И РЕЦЕПТИ ЗА ТВОЕТО ДОМАКИНСТВО",
  title:"Ко ши ям",titleHighlight:"тази седмица?",
  lead:"Кажи кой ще яде, за колко дни и по колко хранения на ден. Получаваш меню с рецепти според режима на хранене и любимите ви храни — и списък на продуктите, които ще ти трябват.",
  under:"Един профил за уеб и Android. Домакинството, предпочитанията и хранителните ограничения остават свързани.",
  demo:"Илюстративен преглед · не е реално меню",week:"Твоята седмица",today:"ДНЕС",meal:"Пилешко с ориз и зеленчуци",mealNote:"Примерна идея · не е генерирана рецепта",
  shopping:"Моят списък",shoppingSub:"Продуктите за рецептите, с количества",book:"Моите рецепти",bookSub:"Запази ястията, които харесвате",
  featureTitle:"Всичко за седмицата — на едно място",featureLead:"От идеята за вечеря до списъка с продукти. Избираш според домакинството си, вместо да започваш от нулата всеки ден.",
  features:[
   ["calendar","План за седмицата","Прегледай закуска, обяд, вечеря и рецептите за всеки ден. Смени ястие, което не ти допада.","/app"],
   ["basket","Списък за пазаруване","Продуктите от всички рецепти в един списък, с количествата за твоето домакинство.","/app#shopping-list"],
   ["book","Моята книга с рецепти","Запази любимите си идеи и лични чернови за по-късно.","/app/recipes"],
   ["users","Домакинство и предпочитания","Задай кой яде, режима на хранене, алергиите, любимите храни и тези, които не искате.","/app/preferences"],
   ["lightbulb","Идеи, трикове и техники","Практични насоки за готвене, съхранение и планиране на седмицата.","/guides"],
   ["news","Новини и обновления","Потвърдени версии, промени и предварително обявена поддръжка.","/blog"]
  ] as const,
  howTitle:"Три лесни стъпки",howLead:"Без сложни настройки преди първата рецепта.",
  steps:[
   ["Настрой домакинството","Въведи възрастни, деца, режим на хранене, алергии и любими храни."],
   ["Избери и прегледай","Избери дните и храненията, виж менюто и смени ястие, което не ти допада."],
   ["Пазарувай и готви","Вземи продуктите по общия списък и следвай стъпките във всяка рецепта."]
  ] as const,
  helpTitle:"Планирай с повече спокойствие",helpBody:"Количествата, мерните единици и алергените са важни. Затова отбелязваме, когато данните са приблизителни или непотвърдени, вместо да ги представяме като гарантирани.",
  helpLink:"Виж идеите и съветите",plansTitle:"Безплатно за всички",free:"Създавай менюта и сменяй ястия без абонамент и без карта.",
  refund:"Условия за прекратяване и възстановяване",discover:"Разгледай идеите",learn:"Как работи",android:"Изтегли за Android",built:"Създадено за реалния ти ден"
 },
 en:{
  eyebrow:"MENUS AND RECIPES FOR YOUR HOUSEHOLD",title:"What should we eat",titleHighlight:"this week?",
  lead:"Tell us who is eating, for how many days and how many meals a day. You get a menu with recipes that fits your diet and favourite foods, plus a list of the ingredients you will need.",
  under:"One account for web and Android. Your household, preferences and dietary restrictions stay connected.",
  demo:"Illustrative preview · not an actual generated menu",week:"Your week",today:"TODAY",meal:"Chicken with rice and vegetables",mealNote:"Example idea · not a generated recipe",
  shopping:"My shopping list",shoppingSub:"The ingredients for your recipes, with amounts",book:"My recipes",bookSub:"Keep the dishes your household likes",
  featureTitle:"Everything for the week in one place",featureLead:"From dinner inspiration to your ingredient list, planned around your household.",
  features:[
   ["calendar","Weekly meal plan","Review breakfasts, lunches, dinners and daily recipes. Swap any dish you do not fancy.","/app"],
   ["basket","Shopping list","The ingredients from every recipe in one list, with amounts for your household.","/app#shopping-list"],
   ["book","Personal recipe book","Save favourite ideas as private recipe drafts.","/app/recipes"],
   ["users","Household and preferences","Set who is eating, your diet, allergies, favourite foods and the ones you avoid.","/app/preferences"],
   ["lightbulb","Ideas, tips and techniques","Everyday ideas for cooking, storage and planning the week.","/en/guides"],
   ["news","News and updates","Verified releases and scheduled maintenance notices.","/en/blog"]
  ] as const,
  howTitle:"Three simple steps",howLead:"Less setup, more useful planning.",
  steps:[["Set up your household","Add adults, children, your diet, allergies and favourite foods."],["Review your plan","Choose the days and meals, see the menu and swap any dish you do not fancy."],["Shop and cook","Buy what is on the list and follow the steps in each recipe."]] as const,
  helpTitle:"Plan with more confidence",helpBody:"Amounts, units and allergens matter. We flag estimated or unverified information rather than presenting it as guaranteed.",
  helpLink:"Browse ideas and guides",plansTitle:"Free for everyone",free:"Create menus and swap meals without a subscription or payment card.",
  refund:"Cancellation and refund policy",discover:"Explore guides",learn:"How it works",android:"Download for Android",built:"Built for your everyday life"
 }
} as const;

export function Landing({lang}:{lang:Lang}){
 const t=WORDS[lang];
 return <div className="ks-landing">
 <section className="ks-hero" aria-labelledby="ks-hero-title"><div className="ks-hero-inner">
   <div className="ks-hero-copy"><span className="ks-overline"><KoIcon name="leaf" size={17}/>{t.eyebrow}</span>
     <h1 id="ks-hero-title">{t.title} <em>{t.titleHighlight}</em></h1>
     <p className="ks-hero-lead">{t.lead}</p>
     <div className="ks-hero-actions"><AuthNav lang={lang}/><a className="ks-hero-download" href="#download"><KoIcon name="mobile" size={18}/>{t.android}</a></div>
     <p className="ks-hero-caption"><KoIcon name="check" size={16}/>{t.under}</p>
   </div>
   <div className="ks-hero-art" aria-label={t.demo}>
     <div className="ks-orbit ks-orbit-one"/><div className="ks-orbit ks-orbit-two"/>
     <div className="ks-preview">
       <div className="ks-preview-top"><span className="ks-preview-logo"><KoIcon name="brand" size={18}/> Ко Ши Ям?</span><span className="ks-preview-dots">•••</span></div>
       <div className="ks-preview-main"><span className="ks-preview-kicker">{t.today}</span><h2>{t.week}</h2>
         <div className="ks-illustration-meal"><div className="ks-foodplate"><span className="ks-foodplate-center"/></div>
           <div><strong>{t.meal}</strong><p>{t.mealNote}</p></div></div>
         <div className="ks-preview-days" aria-hidden="true">{["П","В","С","Ч","П","С","Н"].map((day,i)=><span key={i} className={i===2?"selected":""}>{day}<b>{i+9}</b></span>)}</div>
         <div className="ks-preview-grid"><div><KoIcon name="basket" size={19}/><strong>{t.shopping}</strong><small>{t.shoppingSub}</small></div><div><KoIcon name="book" size={19}/><strong>{t.book}</strong><small>{t.bookSub}</small></div></div>
       </div>
     </div>
     <span className="ks-demo-label">{t.demo}</span>
   </div>
 </div></section>
 <div className="ks-purpose-line"><div className="ks-content-width"><KoIcon name="check" size={19}/>{t.built}<span/><KoIcon name="shield" size={19}/>{lang==="bg"?"Ясни предупреждения за алергени":"Clear allergen notices"}</div></div>
 <section className="ks-section ks-feature-section" id="features"><div className="ks-content-width">
   <div className="ks-section-head"><div><span className="ks-eyebrow">{lang==="bg"?"ТВОЯТ РИТЪМ":"YOUR ROUTINE"}</span><h2>{t.featureTitle}</h2><p>{t.featureLead}</p></div><a className="ks-text-link" href="/app">{lang==="bg"?"Към таблото":"Go to dashboard"}<KoIcon name="arrow" size={18}/></a></div>
   <div className="ks-feature-grid">{t.features.map(([icon,title,text,href],i)=><a className="ks-feature-card" href={href} key={title}>
     <span className={"ks-feature-icon ks-tone-"+i}><KoIcon name={icon as IconName} size={24}/></span><h3>{title}</h3><p>{text}</p><span className="ks-card-arrow"><KoIcon name="arrow" size={18}/></span>
   </a>)}</div>
 </div></section>
 <section className="ks-section ks-how-section" id="how"><div className="ks-content-width">
  <div className="ks-section-head"><div><span className="ks-eyebrow">{lang==="bg"?"ЛЕСНО ЗА НАЧАЛО":"GET STARTED"}</span><h2>{t.howTitle}</h2><p>{t.howLead}</p></div></div>
  <div className="ks-steps">{t.steps.map(([title,body],i)=><div className="ks-step-card" key={title}><span className="ks-step-no">0{i+1}</span><h3>{title}</h3><p>{body}</p></div>)}</div>
 </div></section>
 <section className="ks-section"><div className="ks-content-width"><div className="ks-confidence">
   <div className="ks-confidence-icon"><KoIcon name="shield" size={32}/></div><div><span className="ks-eyebrow">{lang==="bg"?"ПРОЗРАЧНОСТ":"TRANSPARENCY"}</span><h2>{t.helpTitle}</h2><p>{t.helpBody}</p><a href={lang === "en" ? "/en/guides" : "/guides"}>{t.helpLink}<KoIcon name="arrow" size={17}/></a></div>
 </div></div></section>
 <section className="ks-section"><div className="ks-content-width"><h2>{lang==="bg"?"Виж как изглежда една седмица":"See what a week looks like"}</h2><p>{lang==="bg"?"Седем вечери от българската кухня за четирима, с количества и общ списък на продуктите.":"Seven Bulgarian dinners for four, with amounts and one list of ingredients."}</p>
   {lang === "bg" ? <a className="btn" href="/guides/sedmichno-menyu-za-semeystvo">Виж примерното седмично меню за четирима</a> : <a className="btn" href="/en/guides/weekly-meal-plan-for-four">See the weekly meal plan for four</a>}
 </div></section>
 <section className="ks-section" id="pricing"><div className="ks-content-width">
  <div className="ks-section-head"><div><span className="ks-eyebrow">{lang==="bg"?"ПЛАНОВЕ":"PLANS"}</span><h2>{t.plansTitle}</h2><p>{t.free}</p></div></div>
  <p className="ks-pricing-note"><a href={legalHref(lang,"refund")}>{t.refund}</a></p>
 </div></section>
 <div className="ks-content-width ks-getting-started"><GettingStarted lang={lang}/></div>
 </div>;
}
