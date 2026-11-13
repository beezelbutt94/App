import { redirect } from "next/navigation";
import { sessionClient } from "@/lib/supabase";
import { requireStaffMember, type StaffCapability } from "@/lib/staff";

export const dynamic = "force-dynamic";
export const metadata = { title: "Защитен персонален портал · КоШиЯм" };

const destinations: {capability: StaffCapability; href: string; title: string; details: string}[] = [
  { capability: "billing.read", href: "/admin", title: "Оперативен dashboard", details: "Статистика, разходи и абонаменти" },
  { capability: "community.moderate", href: "/admin/community", title: "Модерация", details: "Сигнали, теми и отговори" },
  { capability: "catalog.review", href: "/admin/catalog", title: "Каталози", details: "Продукти, актуалност и проверки" },
  { capability: "billing.grant", href: "/admin/entitlements", title: "Подарени абонаменти", details: "Само собственик: Premium достъп с краен срок" },
  { capability: "staff.manage", href: "/admin/team", title: "Екип и роли", details: "Само собственик: назначения и разрешения" },
  { capability: "staff.manage", href: "/admin/board", title: "Експертен борд", details: "Само собственик: одобряване на AI задачи" },
];
export default async function StaffHome() {
  const staff = await requireStaffMember();
  const client = await sessionClient();
  const { data: assurance, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || assurance?.currentLevel !== "aal2") redirect("/admin/mfa");
  const links = destinations.filter(link => staff.role === "owner" || staff.permissions.includes(link.capability));
  return <main className="wrap admin" style={{paddingTop:40,paddingBottom:96}}>
    <header className="bar"><h1>Персонален служебен портал</h1>
      <form action="/admin/sign-out" method="post"><button type="submit" className="secondary">Изход</button></form>
    </header>
    <p className="note">Достъпът е индивидуален и изисква MFA. Публичната уеб апликация няма връзка към този портал.</p>
    <section className="card" style={{padding:24,margin:"24px 0"}}>
      <p><strong>Роля:</strong> {staff.role}</p>
      <p><strong>Идентификатор за отчетност:</strong> <span className="mono">{staff.marker}</span></p>
      <p className="note">Маркерът не е парола. Всяко действие се проверява спрямо текущите разрешения в базата.</p>
    </section>
    <h2>Разрешени работни области</h2>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:16}}>
      {links.map(link => <a key={link.href} className="card" style={{padding:24,display:"block"}} href={link.href}>
        <h3>{link.title}</h3><p>{link.details}</p>
      </a>)}
    </div>
    {!links.length && <p role="status">Профилът има роля, но няма предоставени работни разрешения.</p>}
  </main>;
}
