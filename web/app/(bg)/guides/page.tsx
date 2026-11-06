import {SiteShell} from "@/components/SiteShell";
import {GuideExplorer} from "@/components/GuideExplorer";
import {KoIcon} from "@/components/KoIcon";
export const metadata={title:"Идеи, трикове и техники | Ко Ши Ям?",description:"Полезни ръководства за седмично меню, пазаруване, рецепти, съхранение и алергени."};
export default function GuidesPage(){
 return <SiteShell lang="bg"><section className="ks-blog-hero"><div className="ks-content-width">
 <span className="ks-eyebrow"><KoIcon name="lightbulb" size={18}/>ПОМОЩ ЗА ВСЕКИ ДЕН</span><h1>Малки трикове за по-лесно хранене.</h1>
 <p>Практични идеи и техники за планиране на меню, готвене и пазаруване. Без сложни правила и празни обещания.</p>
 </div></section><div className="ks-blog-panel"><GuideExplorer/></div></SiteShell>;
}
