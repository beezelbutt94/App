import type {Lang} from "@/lib/legal";
import {GettingStarted} from "./GettingStarted";
import {legalHref} from "./SiteShell";
import {AuthNav} from "./AuthNav";
import {KoIcon,type IconName} from "./KoIcon";
import {BrandMark} from "./BrandMark";

const WORDS={
 bg:{
  eyebrow:"ТВОЯТ ПОМОЩНИК ЗА МЕНЮ И ПОКУПКИ",
  title:"Ко ши ям",titleHighlight:"тази седмица?",
  lead:"Планирай седмичното меню според семейния бюджет. Избери какво да сготвиш, виж какво има в брошурите и събери продуктите в един списък за пазаруване.",
  under:"Един профил за уеб и Android. Изборът ти на магазини, домакинство и хранителни ограничения остава свързан.",
  demo:"Илюстративен преглед · не е реално меню",week:"Твоята седмица",today:"ДНЕС",meal:"Пилешко с ориз и зеленчуци",mealNote:"Примерна идея · не е генерирана рецепта",
  shopping:"Моят списък",shoppingSub:"Всичко за готвене на едно място",budget:"Моят бюджет",budgetSub:"Виж разходите и ориентировъчните цени",
  featureTitle:"Всичко за седмицата — на едно място",featureLead:"От идеята за вечеря до списъка в магазина. Избираш според домакинството си, вместо да започваш от нулата всеки ден.",
  features:[
   ["calendar","План за седмицата","Прегледай закуска, обяд, вечеря и рецептите за всеки ден.","/app"],
   ["basket","Списък за пазаруване","Проверявай количества, разфасовки и източник на цената преди магазина.","/app#shopping-list"],
   ["book","Моята книга с рецепти","Запази любимите си идеи и лични чернови за по-късно.","/app/recipes"],
   ["store","Магазини и наличности","Избери предпочитани магазини и отбележи какво вече имаш вкъщи.","/app/preferences"],
   ["lightbulb","Идеи, трикове и техники","Практични насоки за готвене, съхранение и по-разумно пазаруване.","/guides"],
   ["news","Новини и обновления","Потвърдени версии, промени и предварително обявена поддръжка.","/blog"]
  ] as const,
  howTitle:"Три лесни стъпки",howLead:"Без сложни настройки преди първата рецепта.",
  steps:[
   ["Настрой домакинството","Въведи възрастни, деца, бюджет, предпочитания и алергии."],
   ["Избери и прегледай","Виж менюто за седмицата и провери подходящи ли са рецептите за теб."],
   ["Пазарувай и готви","Използвай общия списък, провери количествата и отвори инструкциите за готвене."]
  ] as const,
  helpTitle:"Планирай с повече спокойствие",helpBody:"Актуалността на офертите, мерните единици и алергените са важни. Затова отбелязваме, когато данните са приблизителни или непотвърдени, вместо да ги представяме като гарантирани.",
  helpLink:"Виж съветите за безопасно пазаруване",plansTitle:"Планове, подходящи за твоето ежедневие",free:"Първо меню до 3 дни — безплатно. Абонаментите се управляват в Android приложението.",
  pricing:[["Седмичен","8 €","/ седмица"],["Месечен","20 €","/ месец"],["Годишен","200 €","/ година"]] as const,refund:"Условия за прекратяване и възстановяване",discover:"Разгледай идеите",learn:"Как работи",android:"Изтегли за Android",built:"Създадено за реалния ти ден"
 },
 en:{
  eyebrow:"YOUR EVERYDAY FOOD & SHOPPING COMPANION",title:"What should we eat",titleHighlight:"this week?",
  lead:"Make family meals easier, find suitable offers and shop with a clear list. Less time wondering what to cook.",
  under:"One account for web and Android. Your stores, household and dietary preferences stay connected.",
  demo:"Illustrative preview · not an actual generated menu",week:"Your week",today:"TODAY",meal:"Chicken with rice and vegetables",mealNote:"Example idea · not a generated recipe",
  shopping:"My shopping list",shoppingSub:"Everything you need in one place",budget:"My budget",budgetSub:"Review estimated costs and price sources",
  featureTitle:"Everything for the week in one place",featureLead:"From dinner inspiration to your supermarket list, planned around your household.",
  features:[
   ["calendar","Weekly meal plan","Review breakfasts, lunches, dinners and daily recipes.","/app"],
   ["basket","Shopping list","Review quantities, package sizes and price sources.","/app#shopping-list"],
   ["book","Personal recipe book","Save favourite ideas as private recipe drafts.","/app/recipes"],
   ["store","Stores and pantry","Set stores and what you already have at home.","/app/preferences"],
   ["lightbulb","Ideas, tips and techniques","Everyday ideas for cooking, storage and smarter shopping.","/en/guides"],
   ["news","News and updates","Verified releases and scheduled maintenance notices.","/blog"]
  ] as const,
  howTitle:"Three simple steps",howLead:"Less setup, more useful planning.",
  steps:[["Set up your household","Choose adults, children, budget, preferences and allergens."],["Review your plan","See the week and check if the recipes suit you."],["Shop and cook","Use one list, verify quantities and follow the cooking steps."]] as const,
  helpTitle:"Plan with more confidence",helpBody:"Store prices, units and allergens matter. We flag estimated or unverified information rather than presenting it as guaranteed.",
  helpLink:"Browse safe shopping tips",plansTitle:"Plans for everyday life",free:"Your first plan, up to 3 days, is free. Subscriptions are managed in the Android app.",
  pricing:[["Weekly","€8","/ week"],["Monthly","€20","/ month"],["Yearly","€200","/ year"]] as const,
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
     <div className="ks-phone-welcome" aria-hidden="true">
       <span className="ks-phone-brand">{lang==="bg"?"КОШИЯМ":"KOSHIYAM"}</span>
       <p className="ks-phone-title">{t.title} {t.titleHighlight}</p>
       <p className="ks-phone-sub">{t.built}</p>
       <BrandMark size={170} strokeWidth={1.1} className="ks-phone-mark"/>
       <span className="ks-phone-dots"><b/><i/><i/><i/></span>
     </div>
     <div className="ks-preview">
       <div className="ks-preview-top"><span className="ks-preview-logo"><BrandMark size={26}/> Ко Ши Ям?</span><span className="ks-preview-bell"><KoIcon name="clock" size={18}/></span></div>
       <div className="ks-preview-main"><span className="ks-preview-kicker">{t.today}</span><h2>{t.week}</h2>
         <div className="ks-illustration-meal"><img className="ks-meal-photo" src="/brand/special-roast-chicken.webp" alt="" width={1200} height={675}/>
           <div><strong>{t.meal}</strong><p>{t.mealNote}</p></div></div>
         <div className="ks-preview-days" aria-hidden="true">{["П","В","С","Ч","П","С","Н"].map((day,i)=><span key={i} className={i===2?"selected":""}>{day}<b>{i+9}</b></span>)}</div>
         <div className="ks-preview-grid"><div><KoIcon name="basket" size={19}/><strong>{t.shopping}</strong><small>{t.shoppingSub}</small></div><div><KoIcon name="wallet" size={19}/><strong>{t.budget}</strong><small>{t.budgetSub}</small></div></div>
       </div>
     </div>
     <span className="ks-demo-label">{t.demo}</span>
   </div>
 </div></section>
 <div className="ks-purpose-line"><div className="ks-content-width"><KoIcon name="check" size={19}/>{t.built}<span/><KoIcon name="shield" size={19}/>{lang==="bg"?"Ясни предупреждения за цени и алергени":"Clear price and allergen notices"}</div></div>
 <section className="ks-section ks-feature-section" id="features"><div className="ks-content-width">
   <div className="ks-section-head"><div><span className="ks-eyebrow">{lang==="bg"?"ТВОЯТ РИТЪМ":"YOUR ROUTINE"}</span><h2>{t.featureTitle}</h2><p>{t.featureLead}</p></div><a className="ks-text-link" href="/app">{lang==="bg"?"Към таблото":"Go to dashboard"}<KoIcon name="arrow" size={18}/></a></div>
   <div className="ks-feature-grid">{t.features.map(([icon,title,text,href],i)=><a className="ks-feature-card" href={href} key={title}>
     <span className={"ks-feature-icon ks-tone-"+i}><KoIcon name={icon as IconName} size={24}/></span><h3>{title}</h3><p>{text}</p><span className="ks-card-arrow"><KoIcon name="arrow" size={18}/></span>
   </a>)}</div>
 </div></section>
 <section className="ks-section ks-how-section" id="how"><div className="ks-content-width">
  <div className="ks-how-layout"><img className="ks-how-art" src="/brand/welcome-kitchen.webp" alt="" width={720} height={960} loading="lazy"/><div>
  <div className="ks-section-head"><div><span className="ks-eyebrow">{lang==="bg"?"ЛЕСНО ЗА НАЧАЛО":"GET STARTED"}</span><h2>{t.howTitle}</h2><p>{t.howLead}</p></div></div>
  <div className="ks-steps">{t.steps.map(([title,body],i)=><div className="ks-step-card" key={title}><span className="ks-step-no">0{i+1}</span><h3>{title}</h3><p>{body}</p></div>)}</div>
  </div></div>
 </div></section>
 <section className="ks-section"><div className="ks-content-width"><div className="ks-confidence">
   <div className="ks-confidence-icon"><KoIcon name="shield" size={32}/></div><div><span className="ks-eyebrow">{lang==="bg"?"ПРОЗРАЧНОСТ":"TRANSPARENCY"}</span><h2>{t.helpTitle}</h2><p>{t.helpBody}</p><a href={lang === "en" ? "/en/guides" : "/guides"}>{t.helpLink}<KoIcon name="arrow" size={17}/></a></div>
 </div></div></section>
 <section className="ks-section"><div className="ks-content-width ks-shop-band"><div className="ks-shop-photos" aria-hidden="true"><img src="/brand/heirloom-bean-stew.webp" alt="" width={800} height={450} loading="lazy"/><img src="/brand/seasonal-harvest-salad.webp" alt="" width={800} height={450} loading="lazy"/></div><div className="ks-shop-copy"><h2>{lang==="bg"?"Планирай пазаруването за седмицата":"Plan your weekly shop"}</h2><p>{lang==="bg"?"Отвори актуалните брошури и провери датите на офертите.":"Browse current flyers and check the offer dates."}</p><a className="btn" href={lang==="bg"?"/broshuri":"/en/brochures"}>{lang==="bg"?"Виж седмичните брошури":"View weekly flyers"}</a>
   {lang === "bg" ? <p><a href="/guides/sedmichno-menyu-za-semeystvo">Виж примерното седмично меню за четирима и списъка с продукти</a></p> : <p><a href="/en/guides/weekly-meal-plan-for-four">See the weekly meal plan for four and its shopping list</a></p>}
 </div></div></section>
 <section className="ks-section" id="pricing"><div className="ks-content-width">
  <div className="ks-section-head"><div><span className="ks-eyebrow">{lang==="bg"?"ЦЕНИ":"PRICING"}</span><h2>{t.plansTitle}</h2><p>{t.free}</p></div></div>
  <div className="ks-pricing-grid">{t.pricing.map(([title,amount,period],i)=><article className={"ks-price-card "+(i===1?"ks-price-featured":"")} key={title}><span className="ks-price-label">{title}</span><div className="ks-price-value">{amount}<small>{period}</small></div><p>{lang==="bg"?"Подновяване до прекратяване · покупка през Android":"Renews until cancelled · purchase in Android"}</p><a href="#download">{lang==="bg"?"Разгледай приложението":"Explore the app"}<KoIcon name="arrow" size={17}/></a></article>)}</div>
  <p className="ks-pricing-note"><a href={legalHref(lang,"refund")}>{t.refund}</a></p>
 </div></section>
 <div className="ks-content-width ks-getting-started"><GettingStarted lang={lang}/></div>
 </div>;
}
