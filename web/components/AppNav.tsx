"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {KoIcon,type IconName} from "./KoIcon";

const LINKS:[string,string,IconName][]=[["/app","Моят ден","home"],["/app#menu-history","Менюта","calendar"],["/app/recipes","Рецепти","book"],
 ["/app#shopping-list","Покупки","basket"],["/app/cards","Карти","wallet"],["/app/preferences","Настройки","settings"],["/app/account","Профил","users"]];
const MORE:[string,string,IconName][]=[["/broshuri","Брошури","news"],["/blog?section=food","Познай храната","leaf"],["/help","Помощ","lightbulb"],["/tips","Хитрини","lightbulb"],["/changelog","Промени","news"]];

/** Workspace navigation: a side menu on wide screens, a scrolling row on tablets (the phone uses the bottom bar). */
export function AppNav(){
 const path=usePathname();
 const current=(href:string)=>!href.includes("#")&&href===path?"page":undefined;
 return <nav className="app-nav" aria-label="Моят КоШиЯм">
  {LINKS.map(([href,label,icon])=><Link key={label} href={href} aria-current={current(href)}><KoIcon name={icon} size={20}/>{label}</Link>)}
  <span className="app-nav-divider" aria-hidden="true"/>
  {MORE.map(([href,label,icon])=><Link key={label} href={href} className="app-nav-more"><KoIcon name={icon} size={20}/>{label}</Link>)}
 </nav>;
}
