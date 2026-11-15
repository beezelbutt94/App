import Link from "next/link";
import type {ReactNode} from "react";
import {KoIcon,type IconName} from "./KoIcon";
import {FounderAdminLink} from "./FounderAdminLink";
import {AppNav} from "./AppNav";
import OfflineSignOut from "./OfflineSignOut";

/** Shared authenticated workspace shell with offline-safe sign-out. */
export function AppShell({children,userId}:{children:ReactNode;lang?:"bg"|"en";userId?:string}) {
 return <>
  <a className="skip-link" href="#app-content">Към съдържанието</a>
  <header className="app-header">
   <div className="wrap app-header-row">
    <Link className="logo" href="/app"><KoIcon name="brand" size={30}/>КоШиЯм</Link>
    <div className="app-header-actions">
     <FounderAdminLink lang="bg" className="btn secondary app-admin-link"/>
     <Link className="btn secondary app-download-link" href="/download"><KoIcon name="mobile" size={18}/><span>Android</span></Link>
     <OfflineSignOut userId={userId}/>
    </div>
   </div>
  </header>
  <nav className="app-bottom-nav" aria-label="Мобилна навигация">
   {([["/app","Днес","home"],["/app#menu-history","Меню","calendar"],["/app#shopping-list","Покупки","basket"],["/app/recipes","Рецепти","book"]] as [string,string,IconName][]).map(([href,label,icon])=>
    <Link key={href} href={href}><KoIcon name={icon} size={22}/><span>{label}</span></Link>)}
   <details className="app-mobile-more">
    <summary aria-label="Още раздели"><KoIcon name="settings" size={22}/><span>Още</span></summary>
    <div className="app-mobile-more-links">
     <Link href="/app/cards">Карти</Link>
     <Link href="/app/preferences">Настройки</Link>
     <Link href="/app/account">Профил</Link>
    </div>
   </details>
  </nav>
  <div className="app-layout"><AppNav/><main id="app-content">{children}</main></div>
  <footer className="app-footer wrap"><span>КоШиЯм · Планирай. Спести. Хапни.</span><Link href="/help">Помощ</Link><Link href="/privacy">Поверителност</Link><Link href="/terms">Условия</Link></footer>
 </>;
/** `userId` lets sign-out send grocery ticks made offline before the local cache is cleared. */
export function AppShell({children,userId}:{children:ReactNode;lang?:"bg"|"en";userId?:string}) {
 return <><a className="skip-link" href="#app-content">Към съдържанието</a><header className="app-header"><div className="wrap app-header-row"><Link className="logo" href="/app"><KoIcon name="brand" size={30}/>КоШиЯм</Link><div className="app-header-actions"><FounderAdminLink lang="bg" className="btn secondary app-admin-link"/><Link className="btn secondary app-download-link" href="/download"><KoIcon name="mobile" size={18}/><span>Android</span></Link><OfflineSignOut userId={userId}/></div></div></header><nav className="app-bottom-nav" aria-label="Мобилна навигация">{[["/app","Днес","home"],["/app/menus","Меню","calendar"],["/app/shopping","Покупки","basket"],["/app/recipes","Рецепти","book"]].map(([href,label,icon])=><Link key={href} href={href}><KoIcon name={icon as IconName} size={22}/><span>{label}</span></Link>)}<details className="app-mobile-more"><summary aria-label="Още раздели"><KoIcon name="settings" size={22}/><span>Още</span></summary><div className="app-mobile-more-links"><Link href="/app/cards">Карти</Link><Link href="/app/preferences">Настройки</Link><Link href="/app/account">Профил</Link><Link href="/broshuri">Брошури</Link></div></details></nav><div className="app-layout"><AppNav/><main id="app-content">{children}</main></div><footer className="app-footer wrap"><span>КоШиЯм · Планирай. Спести. Хапни.</span><Link href="/help">Помощ</Link><Link href="/privacy">Поверителност</Link><Link href="/terms">Условия</Link></footer></>;
}
