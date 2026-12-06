import { familyPackEnabled } from "@/lib/familyPack";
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
  if (!familyPackEnabled()) notFound();
  const { db, user } = await userApi();
  const status = user?.email_confirmed_at
    ? await db.from("family_pack_pilot_state").select("accepting_interest").eq("singleton", true).maybeSingle()
    : null;
  const accepting = status && !status.error && status.data?.accepting_interest === true;

  return (
    <SiteShell lang="bg">
      <section className="block wrap">
        <h1>Тест за Варна · Четири седмици български семейни вечери</h1>
        <p>Планирани са 20 рецепти за 4 порции и четири общи списъка за пазаруване.</p>
        <p>Примерните вечери включват пилешко с ориз, картофена мусака, боб яхния, пълнени чушки и миш-маш.</p>
        <p><strong>Предложена еднократна цена от 9,90 €.</strong> Това е заявка за интерес, без плащане или поръчка.</p>
        {user?.email_confirmed_at ? (
          accepting ? <FamilyPackForm /> : <p role="status">В момента не приемаме тестови заявки.</p>
        ) : (
          <p>За да заявиш интерес, <Link href="/app/login">влез в КоШиЯм</Link> или{" "}
            <Link href="/app/login?mode=register">създай профил</Link>, след което отвори отново тази страница.</p>
        )}
        <p><Link href="/privacy">Поверителност</Link></p>
      </section>
    </SiteShell>
  );
}
