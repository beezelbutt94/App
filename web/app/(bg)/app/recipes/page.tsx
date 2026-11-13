import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import RecipeBookForm from "@/components/RecipeBookForm";
import { loadCatalog } from "@/lib/recipeBook";
import { sessionClient } from "@/lib/supabase";
import { deletePersonalRecipe } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Моята книга с рецепти | КоШиЯм" };
type Props = { searchParams: Promise<{ notice?: string }> };
const notices: Record<string, string> = {
  invalid: "Провери заглавието и линка. При ръчно въвеждане добави съставки или стъпки.",
  saved: "Рецептата е запазена. Някои съставки не са разпознати, затова тя още не се предлага при смяна на ястие.",
  saved_ready: "Рецептата е запазена и може да се избира при смяна на ястие в менюто.",
  deleted: "Рецептата е изтрита.",
  error: "Неуспешно записване. Моля опитай отново.",
  unavailable: "Книгата с рецепти временно не е достъпна.",
  limit: "Достигнат е лимитът от 200 рецепти.",
};
type Row = { id: string; title: string; source_url: string | null; ingredients_text: string; instructions_text: string;
  servings?: number | null; ingredients_json?: unknown; origin?: string };

export default async function RecipeBook({ searchParams }: Props) {
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) redirect("/app/login");
  const query = await searchParams;
  // "*": the page must load on a database without the newest columns too.
  const [{ data, error }, catalog] = await Promise.all([
    db.from("personal_recipe_drafts").select("*").eq("owner_id", user.id).order("created_at", { ascending: false }).limit(200),
    loadCatalog(db),
  ]);
  const rows = (data ?? []) as Row[];
  return <AppShell lang="bg"><div className="wrap ks-app-page">
    <p><Link href="/app">← Моят ден</Link></p>
    <p className="ks-eyebrow">МОИ РЕЦЕПТИ · ЛИЧНО ПРОСТРАНСТВО</p><h1>Моята книга с рецепти</h1>
    <p className="note">Запази рецепта от линк или въведи своя. Рецептите остават лични. Добавеният линк се записва за проверка — автоматично извличане на съставките все още не е включено.</p>
    {query.notice&&notices[query.notice]&&<p role={query.notice==="saved"?"status":"alert"}>{notices[query.notice]}</p>}
    <h1>Моята книга с рецепти</h1>
    <p className="note">Постави линк и ние ще попълним рецептата, въведи своя или запази ястие от менюто с „Запази в книгата“. Рецептите са само твои.</p>
    {query.notice && notices[query.notice] && <p role={query.notice.startsWith("saved") || query.notice === "deleted" ? "status" : "alert"}>{notices[query.notice]}</p>}
    <section className="block">
      <h2>Добави рецепта</h2>
      {catalog ? <RecipeBookForm catalog={catalog} /> : <p role="alert" className="alert">Каталогът със съставки не е достъпен. Презареди страницата.</p>}
      <p className="note">Алергените се проверяват по разпознатите съставки и по текста на рецептата. Проверявай и етикетите на продуктите.</p>
    </section>
    <section className="block">
      <h2>Моите рецепти</h2>
      {error&&<p role="alert" className="alert">Неуспешно зареждане на личните рецепти.</p>}
      {(data??[]).length===0?<p>Все още нямаш лични рецепти.</p>:
        <div className="ks-guide-grid">{(data??[]).map(row=><article className="ks-guide-card" key={row.id}>
          <h3>{row.title}</h3><p className="note">Лична чернова · Алергените не са проверени</p>
          {row.source_url&&<p><a href={row.source_url} target="_blank" rel="noopener noreferrer">Отвори оригиналната рецепта</a></p>}
          {row.ingredients_text&&<p style={{whiteSpace:"pre-wrap"}}>{row.ingredients_text.slice(0,600)}</p>}
          {row.instructions_text&&<p style={{whiteSpace:"pre-wrap"}}>{row.instructions_text.slice(0,600)}</p>}
      <h2>Моите рецепти ({rows.length})</h2>
      {error && <p role="alert" className="alert">Неуспешно зареждане на личните рецепти.</p>}
      {rows.length === 0 ? <p>Все още нямаш лични рецепти.</p> :
        <div className="grid3">{rows.map((row) => <article className="card" key={row.id}>
          <h3>{row.title}</h3>
          <p className="note">{row.origin === "menu" ? "От менюто" : row.origin === "link" ? "От линк" : "Лична рецепта"}
            {row.servings ? ` · ${row.servings} порции` : ""} · {Array.isArray(row.ingredients_json) ? "може да замени ястие в менюто" : "съставките не са напълно разпознати"}</p>
          {row.source_url && <p><a href={row.source_url} target="_blank" rel="noopener noreferrer nofollow">Отвори оригиналната рецепта</a></p>}
          {row.ingredients_text && <details><summary>Съставки</summary><p style={{ whiteSpace: "pre-wrap" }}>{row.ingredients_text.slice(0, 2000)}</p></details>}
          {row.instructions_text && <details><summary>Приготвяне</summary><p style={{ whiteSpace: "pre-wrap" }}>{row.instructions_text.slice(0, 3000)}</p></details>}
          <form action={deletePersonalRecipe}><input type="hidden" name="id" value={row.id} /><button className="btn secondary" type="submit">Изтрий</button></form>
        </article>)}</div>}
    </section>
  </div></AppShell>;
}
