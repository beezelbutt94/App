import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteShell } from "@/components/SiteShell";
import { userApi } from "@/lib/userApi";
import FamilyPackForm from "./FamilyPackForm";

export const metadata: Metadata = {
  title: "Семейни вечери за четири седмици",
  robots: { index: false, follow: false },
};

export default async function FamilyPackPage() {
  if (process.env.FAMILY_PACK_PILOT !== "enabled") notFound();
  const { user } = await userApi();

  return (
    <SiteShell lang="bg">
      <section className="block wrap">
        <h1>Четири седмици български семейни вечери</h1>
        <p>Планирани са 20 рецепти за 4 порции и четири общи списъка за пазаруване.</p>
        <p>Примерни вечери: пилешко с ориз, картофена мусака, боб яхния, пълнени чушки и миш-маш.</p>
        <p><strong>Предложена еднократна цена: 9,90 €.</strong> Това е заявка за интерес, без плащане или поръчка.</p>
        {user ? <FamilyPackForm /> : (
          <p>За да заявиш интерес, <Link href="/app/login">влез в КоШиЯм</Link> или{" "}
            <Link href="/app/login?mode=register">създай профил</Link>, след което отвори отново тази страница.</p>
        )}
        <p><Link href="/privacy">Поверителност</Link></p>
      </section>
    </SiteShell>
  );
}
