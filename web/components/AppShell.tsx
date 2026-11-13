import Link from "next/link";
import type {ReactNode} from "react";
import {KoIcon,type IconName} from "./KoIcon";
import {FounderAdminLink} from "./FounderAdminLink";
import {AppNav} from "./AppNav";
export function AppShell({children}:{children:ReactNode;lang?:"bg"|"en"}) {
 return <><a className="skip-link" href="#app-content">Към съдържанието</a><header className="app-header"><div className="wrap app-header-row"><Link className="logo" href="/app"><KoIcon name="brand" size={30}/>КоШиЯм</Link><div className="app-header-actions"><FounderAdminLink lang="bg" className="btn secondary app-admin-link"/><Link className="btn secondary app-download-link" href="/download"><KoIcon name="mobile" size={18}/><span>Android</span></Link><form action="/app/sign-out" method="post"><button className="btn secondary" type="submit">Изход</button></form></div></div></header><nav className="app-bottom-nav" aria-label="Мобилна навигация">{[["/app","Днес","home"],["/app#menu-history","Меню","calendar"],["/app#shopping-list","Покупки","basket"],["/app/recipes","Рецепти","book"],["/app/preferences","Още","settings"]].map(([href,label,icon])=><Link key={href} href={href}><KoIcon name={icon as IconName} size={22}/><span>{label}</span></Link>)}</nav><div className="app-layout"><AppNav/><main id="app-content">{children}</main></div><footer className="app-footer wrap"><span>КоШиЯм · Планирай. Спести. Хапни.</span><Link href="/help">Помощ</Link><Link href="/privacy">Поверителност</Link><Link href="/terms">Условия</Link></footer></>;
}
