import Link from "next/link";
import {SiteShell} from "@/components/SiteShell";
import {BlogFeed} from "@/components/BlogFeed";
import {KoIcon} from "@/components/KoIcon";
import {getPublicUpdates} from "@/lib/publicUpdates";
export const metadata={title:"Блог, промени и поддръжка | Ко Ши Ям?",description:"Проверени новини, версии, поддръжка, идеи, трикове и техники за КоШиЯм."};
export default async function Blog({searchParams}:{searchParams:Promise<{section?:string}>}){
 const params=await searchParams;
 const updates=await getPublicUpdates();
 return <SiteShell lang="bg">
   <section className="ks-blog-hero"><div className="ks-content-width"><span className="ks-eyebrow"><KoIcon name="news" size={18}/>НОВИНИ ОТ КО ШИ ЯМ?</span>
     <h1>Идеи, новини и малки големи промени.</h1>
     <p>Следи как се развива приложението, какво предстои и кога има обявена поддръжка. Всичко на едно място.</p></div></section>
   <div className="ks-blog-panel"><div className="ks-blog-grid"><section aria-label="Публикации">
     <BlogFeed key={params.section==="maintenance"?"maintenance":"changes"} updates={updates} initialTab={params.section==="maintenance"?"maintenance":"changes"}/>
   </section><aside className="ks-blog-aside">
     <KoIcon name="mail" size={27}/><h2>Не пропускай новото</h2><p>Абонирай се за официалните обновления чрез RSS. Всяка публикация идва от проверена версия или предварително обявена поддръжка.</p>
     <Link href="/blog/feed.xml">Абонирай се за RSS <KoIcon name="arrow" size={17}/></Link>
     <small>Имейл бюлетинът още не е активен. Няма да събираме адреси без потвърждение и политика за поверителност.</small>
     <hr style={{border:0,borderTop:"1px solid #ffffff36",margin:"24px 0"}}/>
     <KoIcon name="lightbulb" size={26}/><h2>Идеи и техники</h2><p>По-лесно планиране, разумни покупки, оползотворяване на храната и идеи за седмично меню.</p>
     <Link href="/guides">Разгледай ръководствата <KoIcon name="arrow" size={17}/></Link>
   </aside></div></div>
 </SiteShell>;
}
