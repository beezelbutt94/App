import Link from "next/link";
import {KoIcon} from "./KoIcon";
import {FOOD_CATEGORIES,SECTION_COPY,blogBase,formatBlogDate,postHref,sectionHref,type BlogPost} from "@/lib/blog";
import {legalHref} from "./SiteShell";

const COPY={
 bg:{blog:"Блог",min:"мин четене",updated:"Публикувано",keyPoints:"Накратко",tips:"Бързи съвети",fact:"Знаеше ли?",sources:"Източници",
  sourcesNote:"Статията е собствен текст, написан по тези публични източници. Отвори ги за пълните подробности.",
  agent:{maintenance:"Агент по поддръжката",tricks:"Агент „Трикове“",food:"Агент „Познай храната“"},
  checked:"Проверена автоматично за безопасност и източници",notice:"Информацията е обща и не е медицински или хранителен съвет. Винаги проверявай етикета, срока на годност и алергените. При бременност, бебета, алергии или заболяване се консултирай със специалист.",
  disclaimer:"Здраве и алергии",related:"Прочети още",cta:"Сложи го в менюто",ctaText:"КоШиЯм съставя седмично меню с рецепти и списък на продуктите според твоето домакинство.",open:"Отвори таблото",download:"Изтегли за Android",other:"Read in English"},
 en:{blog:"Blog",min:"min read",updated:"Published",keyPoints:"In short",tips:"Quick tips",fact:"Did you know?",sources:"Sources",
  sourcesNote:"This article is original writing based on these public sources. Open them for full details.",
  agent:{maintenance:"Maintenance agent",tricks:"Tricks agent",food:"Know-your-food agent"},
  checked:"Automatically checked for safety and sources",notice:"This is general information, not medical or dietary advice. Always check the label, the date and the allergens. If you are pregnant, feeding a baby, have allergies or a medical condition, ask a specialist.",
  disclaimer:"Health & allergies",related:"Read next",cta:"Put it on the menu",ctaText:"KoShiYam builds a weekly menu with recipes and an ingredient list around your household.",open:"Open dashboard",download:"Download for Android",other:"Прочети на български"},
} as const;

export function BlogArticle({post,related,translation}:{post:BlogPost;related:BlogPost[];translation:BlogPost|null}){
 const lang=post.locale,t=COPY[lang],sec=SECTION_COPY[post.section][lang];
 const cat=post.foodCategory?FOOD_CATEGORIES[post.foodCategory]:null;
 const jsonLd={"@context":"https://schema.org","@type":"Article",headline:post.title,description:post.summary,inLanguage:lang,
  datePublished:post.publishedAt,author:{"@type":"Organization",name:"КоШиЯм"},publisher:{"@type":"Organization",name:"КоШиЯм",url:"https://koshiyam.app"},
  mainEntityOfPage:"https://koshiyam.app"+postHref(post),citation:post.sources.map(s=>s.url)};
 return <article className="ks-article" lang={lang}>
  <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(jsonLd).replace(/</g,"\\u003c")}}/>
  <header className="ks-article-hero"><div className="ks-article-width">
   <nav className="ks-breadcrumb" aria-label={lang==="bg"?"Навигация":"Breadcrumb"}>
    <Link href={blogBase(lang)}>{t.blog}</Link><span aria-hidden="true">›</span>
    <Link href={sectionHref(lang,post.section)}>{sec.tab}</Link>
    {cat&&post.foodCategory&&<><span aria-hidden="true">›</span><Link href={sectionHref(lang,"food",post.foodCategory)}>{cat[lang]}</Link></>}
   </nav>
   {cat&&<span className="ks-article-hero-emoji" aria-hidden="true">{cat.emoji}</span>}
   <h1>{post.title}</h1>
   <p className="ks-article-lead">{post.summary}</p>
   <div className="ks-article-byline">
    <span><KoIcon name="chef" size={16}/>{t.agent[post.section]}</span>
    <span><KoIcon name="calendar" size={16}/>{t.updated} <time dateTime={post.publishedAt}>{formatBlogDate(post.publishedAt,lang)}</time></span>
    <span><KoIcon name="clock" size={16}/>{post.readingMinutes} {t.min}</span>
    {post.section!=="maintenance"&&<span><KoIcon name="shield" size={16}/>{t.checked}</span>}
   </div>
   {translation&&<p className="ks-article-translation"><Link href={postHref(translation)} hrefLang={translation.locale}><KoIcon name="globe" size={16}/>{t.other}</Link></p>}
  </div></header>
  <div className="ks-article-width ks-article-body">
   {post.body.key_points.length>0&&<section className="ks-article-box ks-article-keypoints" aria-labelledby="kp"><h2 id="kp">{t.keyPoints}</h2>
    <ul>{post.body.key_points.map(k=><li key={k}><KoIcon name="check" size={17}/>{k}</li>)}</ul></section>}
   {post.body.sections.map((s,i)=><section key={i} className="ks-article-section"><h2>{s.heading}</h2>
    {s.paragraphs.map((p,j)=><p key={j}>{p}</p>)}
    {s.bullets.length>0&&<ul>{s.bullets.map((b,j)=><li key={j}>{b}</li>)}</ul>}
   </section>)}
   {post.body.quick_tips.length>0&&<section className="ks-article-box ks-article-tips" aria-labelledby="qt"><h2 id="qt"><KoIcon name="lightbulb" size={20}/>{t.tips}</h2>
    <ol>{post.body.quick_tips.map(q=><li key={q}>{q}</li>)}</ol></section>}
   {post.body.fun_fact&&<aside className="ks-article-box ks-article-fact"><h2><KoIcon name="brand" size={20}/>{t.fact}</h2><p>{post.body.fun_fact}</p></aside>}
   {post.sources.length>0&&<section className="ks-article-sources" aria-labelledby="src"><h2 id="src">{t.sources}</h2><p>{t.sourcesNote}</p>
    <ol>{post.sources.map(s=><li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title}</a> <span>— {s.publisher}</span></li>)}</ol></section>}
   {post.section!=="maintenance"&&<p className="ks-article-notice"><KoIcon name="shield" size={18}/><span>{t.notice} <Link href={legalHref(lang,"disclaimer")}>{t.disclaimer}</Link></span></p>}
   <section className="ks-article-cta"><div><h2>{t.cta}</h2><p>{t.ctaText}</p></div>
    <div className="ks-article-cta-actions"><Link className="ks-signup" href="/app">{t.open}<KoIcon name="arrow" size={16}/></Link>
     <Link className="ks-hero-download" href={lang==="en"?"/en/download":"/download"}><KoIcon name="mobile" size={18}/>{t.download}</Link></div></section>
   {related.length>0&&<section className="ks-article-related" aria-labelledby="rel"><h2 id="rel">{t.related}</h2><div className="ks-article-related-grid">
    {related.map(r=>{const c=r.foodCategory?FOOD_CATEGORIES[r.foodCategory]:null;return <Link key={r.slug} href={postHref(r)} className="ks-article-related-card">
     <span aria-hidden="true">{c?.emoji??"💡"}</span><strong>{r.title}</strong><small>{r.readingMinutes} {t.min}</small></Link>;})}
   </div></section>}
  </div>
 </article>;
}
