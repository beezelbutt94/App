import Link from "next/link";
import { KoIcon } from "./KoIcon";
import styles from "./AppOverviewNav.module.css";

/** Links point to existing authenticated routes or dashboard anchors. */
export default function AppOverviewNav({ hasToday, hasShopping }: {
  hasToday: boolean;
  hasShopping: boolean;
}) {
  return <nav aria-label="Бърза навигация" className={styles.nav}>
    {hasToday && <a href="#today-overview-title"><KoIcon name="home" size={17}/> Днес</a>}
    <Link href="/app/menus"><KoIcon name="calendar" size={17}/> Менюта</Link>
    {hasShopping && <a href="#shopping-list"><KoIcon name="basket" size={17}/> Покупки тук</a>}
    <Link href="/app/shopping"><KoIcon name="basket" size={17}/> Списък за покупки</Link>
    <Link href="/app/recipes"><KoIcon name="book" size={17}/> Мои рецепти</Link>
    <a href="#menu-history"><KoIcon name="clock" size={17}/> История</a>
    <Link href="/media"><KoIcon name="store" size={17}/> Промоции и брошури</Link>
    <Link href="/app/preferences#pantry"><KoIcon name="basket" size={17}/> Наличности у дома</Link>
    <Link href="/app/preferences#budget"><KoIcon name="clock" size={17}/> Бюджет</Link>
    <Link href="/app/preferences#household"><KoIcon name="home" size={17}/> Домакинство</Link>
    <Link href="/app/preferences#allergies"><KoIcon name="shield" size={17}/> Алергени</Link>
    <Link href="/guides"><KoIcon name="book" size={17}/> Съвети</Link>
    <Link href="/forum"><KoIcon name="home" size={17}/> Общност</Link>
    <Link href="/app/preferences#profile"><KoIcon name="settings" size={17}/> Профил</Link>
    <Link href="/app/preferences"><KoIcon name="settings" size={17}/> Всички настройки</Link>
    <Link href="/help"><KoIcon name="book" size={17}/> Помощ</Link>
  </nav>;
}
