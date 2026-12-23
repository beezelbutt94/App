import Link from "next/link";
import {KoIcon,type IconName} from "./KoIcon";
import {legalHref} from "./SiteShell";
import {ALLERGY_HOLD_ACTIVE} from "@/lib/allergyHold";

// While the service does not serve households with allergies, the help page says so before anyone sets up a profile.
const HOLD_BG:[string,string][]=ALLERGY_HOLD_ACTIVE?[["Правите ли менюта при алергии или безглутеново хранене?","Засега не. Нямаме проверени данни за етикетите и за възможни следи от алергени в продуктите, затова домакинство с посочена алергия или с безглутеново хранене все още не получава меню. Можеш да запазиш тези настройки в профила си."]]:[];
const HOLD_EN:[string,string][]=ALLERGY_HOLD_ACTIVE?[["Do you make menus for households with allergies or a gluten-free diet?","Not yet. We have no verified data on product labels and possible allergen traces, so for now a household with a declared allergy or the gluten-free diet does not get a menu. You can keep those settings in your profile."]]:[];

type Topic={id:string;icon:IconName;title:string;items:[string,string][];links?:[string,string][]};
const COPY:{bg:{eyebrow:string;title:string;lead:string;topics:Topic[];stuck:string;stuckText:string;forum:string;blog:string};en:{eyebrow:string;title:string;lead:string;topics:Topic[];stuck:string;stuckText:string;forum:string;blog:string}}={
 bg:{eyebrow:"ПОМОЩ",title:"Как можем да помогнем?",lead:"Кратки отговори за профила, менюто и рецептите, списъка за пазаруване, абонамента и приложението. Ако не намериш отговор, пиши във форума или от приложението.",
  topics:[
   {id:"start",icon:"home",title:"Първи стъпки",items:[["Как да започна?","Създай профил, мини през настройката на домакинството (хора, деца, режим на хранене, алергии, любими и нежелани продукти) и създай първото меню. Всички менюта и смени на ястия са безплатни. Не се изисква абонамент или карта."],
    ["Мога ли да променя настройките после?","Да. В „Настройки“ можеш да смениш домакинството, дните и храненията, режима на хранене, алергиите, любимите продукти, целта и вида на менюто. Следващото меню използва новите настройки."]],
    links:[["/app/login?mode=register","Създай профил"],["/app/preferences","Настройки"]]},
   {id:"account",icon:"users",title:"Профил и вход",items:[["Забравих паролата си.","На страницата за вход въведи имейла си и натисни „Забравена парола?“. Ще получиш линк за нова парола; линкът важи ограничено време."],
    ["Как да сменя имейла или паролата?","От „Профил“ в приложението. При смяна на имейл потвърждаваш новия адрес от писмото, което ще получиш."],
    ["Как да изтрия профила си?","От „Профил“ → „Изтрий профила завинаги“. Действието е необратимо и прекратява активния абонамент."]],
    links:[["/app/login","Вход"],["/app/account","Профил"]]},
   {id:"menu",icon:"calendar",title:"Меню и рецепти",items:[["Не ми харесва ястие. Какво да направя?","Отвори менюто и натисни „Смени“ при ястието — избираш ново предложение или рецепта от твоята книга. Списъкът за пазаруване се преизчислява."],
    ["Как да запазя своя рецепта?","В „Рецепти“ добави своя рецепта или постави връзка към рецепта от интернет — тя се подрежда автоматично. Харесано ястие от менюто можеш да закачиш в книгата."],
    ["Как работят менютата за деца?","За бебета до 6 месеца не планираме твърда храна. От 6 до 11 месеца има бебешко меню, от 1 до 2 години — меню за малки деца, а от 3 години децата ядат от общите ястия с подходяща порция."]],
    links:[["/app","Моят ден"],["/app/recipes","Рецепти"]]},
   {id:"shopping",icon:"basket",title:"Списък за пазаруване",items:[["Какво има в списъка?","Продуктите от всички рецепти в менюто, събрани на едно място, с количествата за твоето домакинство. Отмятай ги, докато пазаруваш."],
    ["Защо някои количества изглеждат големи?","Списъкът събира нужното за всички хора и всички дни в менюто. Ако число ти се струва необичайно, отвори рецептата и провери количеството там."],
    ["Къде са цените, магазините и брошурите?","КоШиЯм вече съставя само менюта и рецепти. Цените, магазините, брошурите, картите за лоялност, бюджетът и „какво имам вкъщи“ са премахнати от сайта. Във версия 1.4.0 на приложението за Android тези екрани още се виждат и отпадат със следващото му обновяване; менюто вече не зависи от тях."]],
    links:[["/app#shopping-list","Списък за пазаруване"],["/blog?section=food","Познай храната"]]},
   {id:"billing",icon:"wallet",title:"Абонамент и плащания",items:[["Колко струва?","Всички менюта и смени на ястия са безплатни. Не се изисква абонамент или карта."],
    ["Как да прекратя?","От „Профил“ → „Абонамент“. При прекратяване до 48 часа след първата покупка получаваш пълно възстановяване; след това достъпът остава до края на платения период."]],
    links:[["/app/account","Управлявай абонамента"]]},
   {id:"android",icon:"mobile",title:"Приложението за Android",items:[["Как да го инсталирам?","Отвори страницата за изтегляне на телефона си и следвай трите стъпки. Нужен е Android 8.0 или по-нов."],
    ["Как да свържа телефона с профила си?","Влез със същия профил. В уеб настройките има QR код за бързо свързване на устройството."]],
    links:[["/download","Изтегли приложението"]]},
   {id:"safety",icon:"shield",title:"Алергии и безопасност",items:[...HOLD_BG,["Гарантирано ли е, че менюто е без алергени?","Не. Изключваме продуктите, които си посочил, но не можем да гарантираме липса на следи или кръстосан контакт. Винаги проверявай етикета."]]},
  ],
  stuck:"Не намираш отговор?",stuckText:"Опиши проблема във форума или от приложението за Android („Докладвай проблем“). Никога не споделяй пароли или данни за карта.",forum:"Към форума",blog:"Какво ново в приложението"},
 en:{eyebrow:"HELP",title:"How can we help?",lead:"Short answers about your account, menus and recipes, the shopping list, subscriptions and the app. If you don't find an answer, ask in the forum or from the app.",
  topics:[
   {id:"start",icon:"home",title:"Getting started",items:[["How do I start?","Create an account, go through the household setup (people, children, diet, allergies, favourite foods and foods to leave out) and create your first menu. All menus and meal swaps are free. No subscription or card is required."],
    ["Can I change my settings later?","Yes. In Settings you can change the household, the days and meals, your diet, allergies, favourite foods and the menu goal and style. The next menu uses the new settings."]],
    links:[["/en/app/login?mode=register","Create account"],["/app/preferences","Settings"]]},
   {id:"account",icon:"users",title:"Account and sign-in",items:[["I forgot my password.","On the sign-in page enter your email and choose \"Forgot your password?\". You will get a link to set a new password; it is valid for a limited time."],
    ["How do I change my email or password?","From Account in the app. When you change your email, confirm the new address from the email we send."],
    ["How do I delete my account?","Account → Delete account permanently. This cannot be undone and ends an active subscription."]],
    links:[["/en/app/login","Sign in"],["/app/account","Account"]]},
   {id:"menu",icon:"calendar",title:"Menus and recipes",items:[["I don't like a dish. What can I do?","Open the menu and choose Swap on the dish: pick a new suggestion or a recipe from your book. The shopping list is recalculated."],
    ["How do I save my own recipe?","In Recipes, add your own recipe or paste a link to a recipe on the web: it is laid out automatically. You can pin a dish you liked from the menu to your book."],
    ["How do children's menus work?","No solid food is planned for babies under 6 months. From 6 to 11 months there is a baby menu, from 1 to 2 years a toddler menu, and from 3 years children eat the family dishes in a suitable portion."]],
    links:[["/app","My day"],["/app/recipes","Recipes"]]},
   {id:"shopping",icon:"basket",title:"Shopping list",items:[["What is on the list?","The ingredients from every recipe in your menu, added up in one place, with amounts for your household. Tick them off as you shop."],
    ["Why do some amounts look large?","The list adds up what everyone needs for every day of the menu. If a number looks unusual, open the recipe and check the amount there."],
    ["Where are the prices, shops and brochures?","KoShiYam now makes menus and recipes only. Prices, shops, brochures, loyalty cards, the budget and \"what I have at home\" have been removed from the website. Version 1.4.0 of the Android app still shows those screens until its next update; your menu no longer depends on them."]],
    links:[["/app#shopping-list","Shopping list"],["/en/blog?section=food","Know your food"]]},
   {id:"billing",icon:"wallet",title:"Subscription and payments",items:[["How much does it cost?","All menus and meal swaps are free. No subscription or card is required."],
    ["How do I cancel?","Account → Subscription. Cancelling within 48 hours of the first purchase gives a full refund; after that you keep access until the end of the paid period."]],
    links:[["/app/account","Manage subscription"]]},
   {id:"android",icon:"mobile",title:"The Android app",items:[["How do I install it?","Open the download page on your phone and follow the three steps. Android 8.0 or later is required."],
    ["How do I link my phone to my account?","Sign in with the same account. The web settings show a QR code to link a device quickly."]],
    links:[["/en/download","Download the app"]]},
   {id:"safety",icon:"shield",title:"Allergies and safety",items:[...HOLD_EN,["Is the menu guaranteed allergen-free?","No. We leave out the foods you listed, but we cannot guarantee there are no traces or cross-contact. Always check the label."]]},
  ],
  stuck:"Can't find an answer?",stuckText:"Describe the problem in the forum or from the Android app (Report an issue). Never share passwords or card details.",forum:"Go to the forum",blog:"What's new in the app"},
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
    {x.items.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}
    {x.links&&<p className="ks-help-links">{x.links.map(([href,label])=><Link key={href} href={href}>{label}<KoIcon name="arrow" size={15}/></Link>)}</p>}
    {x.id==="safety"&&<p className="ks-help-links"><Link href={legalHref(lang,"disclaimer")}>{lang==="bg"?"Здраве и алергии":"Health & allergies"}<KoIcon name="arrow" size={15}/></Link></p>}
   </section>)}
   <section className="ks-help-stuck"><h2>{t.stuck}</h2><p>{t.stuckText}</p>
    <p className="ks-help-links"><Link className="ks-signup" href="/forum">{t.forum}<KoIcon name="arrow" size={16}/></Link><Link href={lang==="en"?"/en/blog":"/blog"}>{t.blog}<KoIcon name="arrow" size={15}/></Link></p></section>
  </div>
 </div>;
}
