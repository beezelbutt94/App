import Link from "next/link";
import type { ReactNode } from "react";
import { LEGAL_DOCS, type Lang, type LegalSlug } from "@/lib/legal";

export const legalHref = (lang: Lang, slug: LegalSlug) => (lang === "en" ? `/en/${slug}` : `/${slug}`);

const T = {
  bg: { how: "Как работи", pricing: "Цени", account: "Уеб приложение", login: "Вход", android: "Android", other: "English", otherHref: "/en", home: "/" },
  en: { how: "How it works", pricing: "Pricing", account: "Web app", login: "Log in", android: "Android", other: "Български", otherHref: "/", home: "/en" },
};

export function SiteShell({ lang, children, alternate }: { lang: Lang; children: ReactNode; alternate?: string }) {
  const t = T[lang];
  return (
    <>
      <a className="skip-link" href="#main-content">{lang === "en" ? "Skip to content" : "Към съдържанието"}</a>
      <header className="site">
        <div className="wrap">
          <Link className="logo" href={t.home}>КоШиЯм</Link>
          <nav className="site" aria-label="main">
            <a href={`${t.home}#how`}>{t.how}</a>
            <a href={`${t.home}#pricing`}>{t.pricing}</a>
            <a href={`${t.home}#faq`}>{lang === "en" ? "Help" : "Помощ"}</a>
            <Link className="platform-nav" href="/app">{t.account}</Link>
            <Link className="login-nav" href={lang === "en" ? "/en/app/login" : "/app/login"}>{t.login}</Link>
            <a className="android-nav" href={`${t.home}#download`}>{t.android}</a>
            <Link className="lang" href={alternate ?? t.otherHref} hrefLang={lang === "bg" ? "en" : "bg"}>{t.other}</Link>
          </nav>
        </div>
      </header>
      <main id="main-content">{children}</main>
      <footer className="site" id="legal-links">
        <div className="wrap">
          <h2>{lang === "en" ? "Legal information" : "Правна информация"}</h2>
          <div className="links">
            {(Object.keys(LEGAL_DOCS) as LegalSlug[]).map((slug) => (
              <Link key={slug} href={legalHref(lang, slug)}>{LEGAL_DOCS[slug][lang]}</Link>
            ))}
          </div>
          <p>
            {lang === "bg"
              ? "КоШиЯм не е свързан с, одобрен или спонсориран от Kaufland, Lidl, BILLA или METRO. Цените са ориентировъчни; винаги проверявайте етикетите за алергени."
              : "КоШиЯм is not affiliated with, endorsed or sponsored by Kaufland, Lidl, BILLA or METRO. Prices are estimates; always check labels for allergens."}
          </p>
          <p>© {new Date().getFullYear()} ПЕШЕЦ ЕООД (PESHETS LTD) · ЕИК 208456762 · koshiyam.app</p>
        </div>
      </footer>
    </>
  );
}
