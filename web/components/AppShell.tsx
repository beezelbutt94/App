import Link from "next/link";
import type {ReactNode} from "react";
import {KoIcon,type IconName} from "./KoIcon";
import OfflineSignOut from "./OfflineSignOut";
const links:[string,string,IconName][]=[["/app","Моят ден","home"],["/app/menus","Менюта","calendar"],["/app/recipes","Рецепти","book"],["/app/shopping","Покупки","basket"],["/app/cards","Карти","wallet"],["/app/preferences","Настройки","settings"]];
/** `userId` lets sign-out send grocery ticks made offline before the local cache is cleared. */
export function AppShell({children,userId}:{children:ReactNode;lang?:"bg"|"en";userId?:string}) {
 return <><a className="skip-link" href="#app-content">Към съдържанието</a><header className="app-header"><div className="wrap app-header-row"><Link className="logo" href="/app"><KoIcon name="brand" size={30}/>КоШиЯм</Link><OfflineSignOut userId={userId}/></div><nav className="wrap app-nav" aria-label="Моят КоШиЯм">{links.map(([href,label,icon])=><Link key={label} href={href}><KoIcon name={icon} size={20}/>{label}</Link>)}</nav></header><nav className="app-bottom-nav" aria-label="Мобилна навигация">{[["/app","Днес","home"],["/app/menus","Меню","calendar"],["/app/shopping","Покупки","basket"],["/app/recipes","Рецепти","book"],["/app/preferences","Още","settings"]].map(([href,label,icon])=><Link key={href} href={href}><KoIcon name={icon as IconName} size={22}/><span>{label}</span></Link>)}</nav><main id="app-content">{children}</main><footer className="app-footer wrap"><span>КоШиЯм · Планирай. Спести. Хапни.</span><Link href="/privacy">Поверителност</Link><Link href="/terms">Условия</Link></footer></>;
}
