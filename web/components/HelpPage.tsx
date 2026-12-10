import Link from "next/link";
import {KoIcon,type IconName} from "./KoIcon";
import {legalHref} from "./SiteShell";

type Topic={id:string;icon:IconName;title:string;items:[string,string][];links?:[string,string][]};
const COPY:{bg:{eyebrow:string;title:string;lead:string;topics:Topic[];stuck:string;stuckText:string;forum:string;blog:string};en:{eyebrow:string;title:string;lead:string;topics:Topic[];stuck:string;stuckText:string;forum:string;blog:string}}={
 bg:{eyebrow:"ПОМОЩ",title:"Как можем да помогнем?",lead:"Кратки отговори за профила, менюто, покупките, абонамента и приложението. Ако не намериш отговор, можеш да зададеш общ въпрос във форума.",
  topics:[
   {id:"start",icon:"home",title:"Първи стъпки",items:[["Как да започна?","Създай профил, мини през настройката на домакинството (хора, деца, бюджет, режим, алергии, магазини) и създай първото меню. Първото меню за до 3 дни е безплатно."],
    ["Мога ли да променя настройките после?","Да. В „Настройки“ можеш да смениш домакинството, целта и стила на менюто, магазините и какво имаш вкъщи. Следващото меню използва новите настройки."]],
    links:[["/app/login?mode=register","Създай профил"],["/app/preferences","Настройки"]]},
   {id:"account",icon:"users",title:"Профил и вход",items:[["Забравих паролата си.","На страницата за вход въведи имейла си и натисни „Забравена парола?“. Ще получиш линк за нова парола; линкът важи ограничено време."],
    ["Как да сменя имейла или паролата?","От „Профил“ в приложението. При смяна на имейл потвърждаваш новия адрес от писмото, което ще получиш."],
    ["Как да изтрия профила си?","От „Профил“ → „Изтрий профила завинаги“. Действието е необратимо и прекратява активния абонамент."]],
    links:[["/app/login","Вход"],["/app/account","Профил"]]},
   {id:"menu",icon:"calendar",title:"Меню и рецепти",items:[["Не ми харесва ястие. Какво да направя?","Отвори менюто и натисни „Смени“ при ястието — избираш ново предложение или рецепта от твоята книга. Списъкът за пазаруване се преизчислява."],
    ["Как да запазя своя рецепта?","В „Рецепти“ добави своя рецепта или постави връзка към рецепта от интернет — тя се подрежда автоматично. Харесано ястие от менюто можеш да закачиш в книгата."],
    ["Как работят менютата за деца?","За бебета до 6 месеца не планираме твърда храна. От 6 до 11 месеца има бебешко меню, от 1 до 2 години — меню за малки деца, а от 3 години децата ядат от общите ястия с подходяща порция."]],
    links:[["/app","Моят ден"],["/app/recipes","Рецепти"]]},
   {id:"shopping",icon:"basket",title:"Покупки и цени",items:[["Колко точни са цените?","Показваме дали цената е потвърдена от магазина, оценена от скорошни цени или липсва. Проверявай цената на място — промоциите се сменят."],
    ["Защо купувам повече, отколкото рецептата иска?","Продуктите се продават в цели опаковки. Списъкът показва и колко ще използваш, и колко трябва да купиш."]],
    links:[["/app/shopping","Покупки"],["/blog?section=food","Познай храната"]]},
   {id:"billing",icon:"wallet",title:"Абонамент и плащания",items:[["Колко струва?","Първото меню за до 3 дни е безплатно. Абонаментът е 8 € седмично, 20 € месечно или 200 € годишно и се подновява до прекратяване."],
    ["Как да прекратя?","Отвори „Профил“ → „Абонамент“. Провери условията за прекратяване и възстановяване, преди да потвърдиш."]],
    links:[["/app/account#account-subscription","Управлявай абонамента"],["/refund","Условия за прекратяване и възстановяване"]]},
   {id:"android",icon:"mobile",title:"На телефона",items:[["Как да го инсталирам?","Отвори КоШиЯм в браузъра. За пряк достъп използвай „Добавяне на началния екран“."],
    ["Как да свържа телефона с профила си?","Влез с профила си в браузъра на телефона. Отвори менюто онлайн, преди да използваш списъка без връзка."]],
    links:[["/download","Добави на началния екран"]]},
   {id:"safety",icon:"shield",title:"Алергии и безопасност",items:[["Гарантирано ли е, че менюто е без алергени?","Не. Изключваме продуктите, които си посочил, но не можем да гарантираме липса на следи или кръстосан контакт. Винаги проверявай етикета."]]},
  ],
  stuck:"Не намираш отговор?",stuckText:"За общи въпроси използвай форума. Не публикувай пароли, здравна информация или данни за плащане.",forum:"Към форума",blog:"Какво ново в приложението"},
 en:{eyebrow:"HELP",title:"How can we help?",lead:"Short answers about your account, menus, shopping, subscriptions and the app. If you don't find an answer, ask a general question in the forum.",
  topics:[
   {id:"start",icon:"home",title:"Getting started",items:[["How do I start?","Create an account, go through the household setup (people, children, budget, diet, allergies, stores) and create your first menu. Your first menu of up to 3 days is free."],
    ["Can I change my settings later?","Yes. In Settings you can change the household, the menu goal and style, your stores and what you have at home. The next menu uses the new settings."]],
    links:[["/en/app/login?mode=register","Create account"],["/app/preferences","Settings"]]},
   {id:"account",icon:"users",title:"Account and sign-in",items:[["I forgot my password.","On the sign-in page enter your email and choose \"Forgot your password?\". You will get a link to set a new password; it is valid for a limited time."],
    ["How do I change my email or password?","From Account in the app. When you change your email, confirm the new address from the email we send."],
    ["How do I delete my account?","Account → Delete account permanently. This cannot be undone and ends an active subscription."]],
    links:[["/en/app/login","Sign in"],["/app/account","Account"]]},
   {id:"menu",icon:"calendar",title:"Menus and recipes",items:[["I don't like a dish. What can I do?","Open the menu and choose Swap on the dish. Pick a new suggestion or a recipe from your book. The shopping list is recalculated."],
    ["How do I save my own recipe?","In Recipes, add your own recipe or paste a link to a recipe on the web. You can pin a dish you liked from the menu to your book."],
    ["How do children's menus work?","No solid food is planned for babies under 6 months. From 6 to 11 months there is a baby menu, from 1 to 2 years a toddler menu, and from 3 years children eat the family dishes in a suitable portion."]],
    links:[["/app","My day"],["/app/recipes","Recipes"]]},
   {id:"shopping",icon:"basket",title:"Shopping and prices",items:[["How accurate are the prices?","We show whether a price is confirmed by the store, estimated from recent prices or missing. Check the price in the shop: offers change."],
    ["Why do I buy more than the recipe needs?","Products come in whole packs. The list shows both how much you will use and how much to buy."]],
    links:[["/app/shopping","Shopping"],["/en/blog?section=food","Know your food"]]},
   {id:"billing",icon:"wallet",title:"Subscription and payments",items:[["How much does it cost?","Your first menu of up to 3 days is free. The subscription is €8 a week, €20 a month or €200 a year and renews until cancelled."],
    ["How do I cancel?","Open Account → Subscription. Review the cancellation and refund terms before confirming."]],
    links:[["/app/account#account-subscription","Manage subscription"],["/en/refund","Cancellation and refunds"]]},
   {id:"android",icon:"mobile",title:"On your phone",items:[["How do I install it?","Open KoShiYam in your browser. For quicker access, use Add to Home Screen."],
    ["How do I link my phone to my account?","Sign in with the same account on your phone. The dashboard is in Bulgarian. Open your menu online before using the list offline."]],
    links:[["/en/download","Add to your home screen"]]},
   {id:"safety",icon:"shield",title:"Allergies and safety",items:[["Is the menu guaranteed allergen-free?","No. We leave out the foods you listed, but we cannot guarantee there are no traces or cross-contact. Always check the label."]]},
  ],
  stuck:"Can't find an answer?",stuckText:"Use the forum for general questions. Keep passwords, health and payment information private.",forum:"Go to the forum",blog:"What's new in the app"},
};

export function HelpPage({lang}:{lang:"bg"|"en"}){
 const t=COPY[lang];
 return <div className="ks-help">
  <section className="ks-blog-hero"><div className="ks-content-width">
   <span className="ks-eyebrow"><KoIcon name="lightbulb" size={18}/>{t.eyebrow}</span><h1>{t.title}</h1><p>{t.lead}</p>
   <nav className="ks-chip-row ks-help-jump" aria-label={t.title}>{t.topics.map(x=><a key={x.id} href={"#"+x.id}><KoIcon name={x.icon} size={16}/>{x.title}</a>)}</nav>
  </div></section>
  <div className="ks-content-width ks-help-body">
   {t.topics.map(x=><section key={x.id} id={x.id} className="ks-help-topic" aria-labelledby={x.id+"-title"}>
    <h2 id={x.id+"-title"}><span aria-hidden="true"><KoIcon name={x.icon} size={20}/></span>{x.title}</h2>
    {x.items.map(([q,a],i)=><details key={q} open={x.id==="billing"&&i===0}><summary>{q}</summary><p>{a}</p></details>)}
    {x.links&&<p className="ks-help-links">{x.links.map(([href,label])=><a key={href} href={href}>{label}<KoIcon name="arrow" size={15}/></a>)}</p>}
    {x.id==="safety"&&<p className="ks-help-links"><Link href={legalHref(lang,"disclaimer")}>{lang==="bg"?"Здраве и алергии":"Health & allergies"}<KoIcon name="arrow" size={15}/></Link></p>}
   </section>)}
   <section className="ks-help-stuck"><h2>{t.stuck}</h2><p>{t.stuckText}</p>
    <p className="ks-help-links"><Link className="ks-signup" href="/forum">{t.forum}<KoIcon name="arrow" size={16}/></Link><Link href={lang==="en"?"/en/blog":"/blog"}>{t.blog}<KoIcon name="arrow" size={15}/></Link></p></section>
  </div>
 </div>;
}
