import Link from "next/link";
import styles from "./AppOverviewNav.module.css";

/** Only points at anchors that exist on the current page. */
export default function AppOverviewNav({ hasToday, hasShopping }: {
  hasToday: boolean;
  hasShopping: boolean;
}) {
  return <nav aria-label="Бърза навигация" className={styles.nav}>
    {hasToday && <a href="#today-overview-title">Днес</a>}
    {hasShopping && <a href="#shopping-list">Пазаруване</a>}
    <a href="#menu-history">История</a>
    <Link href="/app/preferences">Настройки</Link>
  </nav>;
}
