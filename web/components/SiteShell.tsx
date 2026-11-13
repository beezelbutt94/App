import Link from "next/link";
import type {ReactNode} from "react";
import {LEGAL_DOCS,type Lang,type LegalSlug} from "@/lib/legal";
import {AuthNav} from "./AuthNav";
import {KoIcon} from "./KoIcon";
export const legalHref=(lang:Lang,slug:LegalSlug)=>lang==="en"?"/en/"+slug:"/"+slug;
const NAV={
 bg:{home:"/",how:"Как работи",features:"Възможности",guides:"Идеи и съвети",news:"Блог",blog:"/blog",brochures:"Брошури",brochuresUrl:"/broshuri",community:"Общност",language:"English",langUrl:"/en",download:"/download",get:"Изтегли",getLong:"Изтегли приложението"},
 en:{home:"/en",how:"How it works",features:"Features",guides:"Ideas & guides",news:"Blog",blog:"/en/blog",brochures:"Brochures",brochuresUrl:"/en/brochures",community:"Community",language:"Български",langUrl:"/",download:"/en/download",get:"Get the app",getLong:"Download the app"}
} as const;
export function SiteShell({lang,children,alternate}:{lang:Lang;children:ReactNode;alternate?:string}){
 const n=NAV[lang],en=lang==="en";
 return <>
 <a className="skip-link" href="#main-content">{en?"Skip to content":"Към съдържанието"}</a>
 <header className="site ks-topbar"><div className="ks-header-inner">
 <Link className="ks-brand" href={n.home} aria-label={en?"KoShiYam home":"Ко Ши Ям — начало"}><span className="ks-brand-icon"><KoIcon name="brand" size={27}/></span><span>Ко Ши Ям<span className="ks-brand-q">?</span></span></Link>
 <nav className="ks-desktop-links" aria-label={en?"Main navigation":"Основна навигация"}>
 <Link href={n.home+"#how"}>{n.how}</Link><Link href={n.home+"#features"}>{n.features}</Link><Link href={n.brochuresUrl}>{n.brochures}</Link><Link href="/guides">{n.guides}</Link><Link href={n.blog}>{n.news}</Link><Link href="/forum">{n.community}</Link>
 </nav>
 <div className="ks-header-actions"><Link className="ks-header-download" href={n.download} aria-label={n.getLong}><KoIcon name="mobile" size={18}/><span>{n.get}</span></Link><Link className="ks-lang" href={alternate??n.langUrl} hrefLang={en?"bg":"en"}><KoIcon name="globe" size={17}/><span>{n.language}</span></Link><AuthNav lang={lang}/></div>
 <details className="ks-mobile-nav"><summary aria-label={en?"Open menu":"Отвори менюто"}><KoIcon name="menu" size={23}/></summary><nav aria-label={en?"Mobile navigation":"Мобилно меню"}>
 <Link href={n.home+"#how"}>{n.how}</Link><Link href={n.home+"#features"}>{n.features}</Link><Link href={n.brochuresUrl}>{n.brochures}</Link><Link href="/guides">{n.guides}</Link><Link href={n.blog}>{n.news}</Link><Link href="/forum">{n.community}</Link><Link href={n.download}>{n.getLong}</Link><div className="ks-mobile-account"><AuthNav lang={lang}/></div></nav></details>
 </div></header>
 <main id="main-content">{children}</main>
 <footer className="site ks-footer"><div className="ks-footer-inner">
 <div className="ks-footer-intro"><div className="ks-footer-brand"><span className="ks-brand-icon"><KoIcon name="brand" size={24}/></span><strong>Ко Ши Ям?</strong></div><p>{en?"Less guessing. More good food. Meals and shopping for everyday life.":"По-малко чудене. Повече вкус. Меню и покупки, съобразени с ежедневието."}</p></div>
 <div><strong>{en?"Platform":"Платформа"}</strong><Link href="/app">{en?"Dashboard":"Моето табло"}</Link><Link href="/app/recipes">{en?"Recipe book":"Книга с рецепти"}</Link><Link href="/media">{en?"Brochures & videos":"Брошури и видеа"}</Link><Link href="/forum">{en?"Community":"Форум"}</Link></div>
 <div><strong>{en?"Discover":"Полезно"}</strong><Link href="/blog">{en?"News & maintenance":"Новини и поддръжка"}</Link><Link href="/guides">{en?"Guides":"Идеи и техники"}</Link><Link href={n.home+"#pricing"}>{en?"Plans":"Планове"}</Link>{en?<Link href={n.home+"#faq"}>Help</Link>:<Link href="/help">Помощ</Link>}</div>
 <div><strong>{en?"Discover":"Полезно"}</strong><Link href={n.download}>{n.getLong}</Link><Link href={n.blog}>{en?"Blog":"Блог"}</Link><Link href={n.blog+"?section=food"}>{en?"Know your food":"Познай храната"}</Link><Link href="/guides">{en?"Guides":"Идеи и техники"}</Link><Link href={n.home+"#pricing"}>{en?"Plans":"Планове"}</Link><Link href={en?"/en/help":"/help"}>{en?"Help":"Помощ"}</Link></div>
 <div><strong>{en?"Legal":"Правна информация"}</strong>{(Object.keys(LEGAL_DOCS) as LegalSlug[]).map(slug=><Link key={slug} href={legalHref(lang,slug)}>{LEGAL_DOCS[slug][lang]}</Link>)}</div>
 </div><div className="ks-footer-bottom"><span>© {new Date().getFullYear()} ПЕШЕЦ ЕООД (PESHETS LTD) · ЕИК 208456762 · koshiyam.app</span><span>{en?"Not affiliated with supermarkets. Check actual prices and allergen labels.":"Не сме свързани с търговските вериги. Цените може да са приблизителни; проверявай етикетите и алергените."}</span></div></footer>
 </>;
}
