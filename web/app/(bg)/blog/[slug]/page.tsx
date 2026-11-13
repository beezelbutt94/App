import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {SiteShell} from "@/components/SiteShell";
import {BlogArticle} from "@/components/BlogArticle";
import {getBlogPost,postHref,relatedPosts,translationOf} from "@/lib/blog";
export const revalidate=600;
export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{
 const {slug}=await params;
 const found=await getBlogPost("bg",slug);
 if(!found) return {title:"Статията не е намерена"};
 const {post}=found;const other=await translationOf(post);
 const languages:Record<string,string>={bg:postHref(post)};if(other) languages[other.locale]=postHref(other);
 return {title:post.title,description:post.summary,alternates:{canonical:postHref(post),languages},
  openGraph:{type:"article",title:post.title,description:post.summary,publishedTime:post.publishedAt,locale:"bg_BG"}};
}
export default async function BlogPostPage({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const found=await getBlogPost("bg",slug);
 if(!found) notFound();
 const {post,posts}=found;
 const translation=await translationOf(post);
 return <SiteShell lang="bg" alternate={translation?postHref(translation):"/en/blog"}>
  <BlogArticle post={post} related={relatedPosts(post,posts)} translation={translation}/>
 </SiteShell>;
}
