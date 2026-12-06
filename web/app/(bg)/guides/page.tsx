import Link from "next/link";
import {SiteShell} from "@/components/SiteShell";
import {GuideExplorer} from "@/components/GuideExplorer";
import {KoIcon} from "@/components/KoIcon";
export const metadata = {
  title: "Съвети за седмично меню и пазаруване",
  description: "Практични ръководства за планиране на семейно меню, избор на продукти и съхранение на храна.",
  alternates: { canonical: "/guides", languages: { bg: "/guides", en: "/en/guides" } },
};
export default function GuidesPage(){
 return <SiteShell lang="bg" alternate="/en/guides"><section className="ks-blog-hero"><div className="ks-content-width">
 <span className="ks-eyebrow"><KoIcon name="lightbulb" size={18}/>ПОМОЩ ЗА ВСЕКИ ДЕН</span><h1>Малки трикове за по-лесно хранене.</h1>
 <p>Практични идеи и техники за планиране на меню, готвене и пазаруване. Без сложни правила и празни обещания.</p>
 <p><Link href="/guides/sedmichno-menyu-za-semeystvo">Примерно седмично меню за четирима със списък за пазаруване</Link></p>
 </div></section><div className="ks-blog-panel"><GuideExplorer/></div></SiteShell>;
}
