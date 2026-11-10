import Link from "next/link";
import type {ReactNode} from "react";
import {KoIcon,type IconName} from "./KoIcon";
const links:[string,string,IconName][]=[["/app","Моят ден","home"],["/app#menu-history","Менюта","calendar"],["/app/recipes","Рецепти","book"],["/app#shopping-list","Покупки","basket"],["/app/cards","Карти","wallet"],["/app/preferences","Настройки","settings"],["/blog","Хитрини","lightbulb"],["/changelog","Промени","news"]];
export function AppShell({children}:{children:ReactNode;lang?:"bg"|"en"}) {
 return <><a className="skip-link" href="#app-content">Към съдържанието</a><header className="app-header"><div className="wrap app-header-row"><Link className="logo" href="/app"><KoIcon name="brand" size={30}/>КоШиЯм</Link><form action="/app/sign-out" method="post"><button className="btn secondary" type="submit">Изход</button></form></div><nav className="wrap app-nav" aria-label="Моят КоШиЯм">{links.map(([href,label,icon])=><Link key={label} href={href}><KoIcon name={icon} size={20}/>{label}</Link>)}</nav></header><main id="app-content">{children}</main><footer className="app-footer wrap"><span>КоШиЯм · Планирай. Спести. Хапни.</span><Link href="/privacy">Поверителност</Link><Link href="/terms">Условия</Link></footer></>;
}
