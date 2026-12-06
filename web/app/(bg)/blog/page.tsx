import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {BlogHome} from "@/components/BlogHome";
import {blogBase,getBlogPosts,isBlogSection,isFoodCategory,sectionHref} from "@/lib/blog";
import {getPublicUpdates} from "@/lib/publicUpdates";
export const revalidate=600;
export const metadata:Metadata={title:"Блог: поддръжка, трикове и познай храната | Ко Ши Ям?",description:"Какво ново в КоШиЯм, забавни кухненски трикове и енциклопедия как да избираш качествена храна — от зеленчуци и плодове до риба, месо и млечни продукти.",
 alternates:{canonical:"/blog",languages:{bg:"/blog",en:"/en/blog"},types:{"application/rss+xml":"/blog/feed.xml"}}};
export default async function Blog({searchParams}:{searchParams:Promise<{section?:string;category?:string}>}){
 const params=await searchParams;
 const section=isBlogSection(params.section)?params.section:"all";
 const category=section==="food"&&isFoodCategory(params.category)?params.category:null;
 const [posts,updates]=await Promise.all([getBlogPosts("bg"),section==="maintenance"?getPublicUpdates():Promise.resolve([])]);
 return <SiteShell lang="bg" alternate={section==="all"?blogBase("en"):sectionHref("en",section,category??undefined)}>
  <BlogHome lang="bg" section={section} category={category} posts={posts} updates={updates}/>
 </SiteShell>;
}
