import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {BlogHome} from "@/components/BlogHome";
import {blogBase,getBlogPosts,isBlogSection,isFoodCategory,sectionHref} from "@/lib/blog";
import {getPublicUpdates} from "@/lib/publicUpdates";
export const revalidate=600;
export const metadata:Metadata={title:"Blog: maintenance, tricks and know your food | KoShiYam",description:"What is new in KoShiYam, fun kitchen tricks and an encyclopedia for choosing quality food, from vegetables and fruit to fish, meat and dairy.",
 alternates:{canonical:"/en/blog",languages:{bg:"/blog",en:"/en/blog"},types:{"application/rss+xml":"/en/blog/feed.xml"}}};
export default async function Blog({searchParams}:{searchParams:Promise<{section?:string;category?:string}>}){
 const params=await searchParams;
 const section=isBlogSection(params.section)?params.section:"all";
 const category=section==="food"&&isFoodCategory(params.category)?params.category:null;
 const [posts,updates]=await Promise.all([getBlogPosts("en"),section==="maintenance"?getPublicUpdates():Promise.resolve([])]);
 return <SiteShell lang="en" alternate={section==="all"?blogBase("bg"):sectionHref("bg",section,category??undefined)}>
  <BlogHome lang="en" section={section} category={category} posts={posts} updates={updates}/>
 </SiteShell>;
}
