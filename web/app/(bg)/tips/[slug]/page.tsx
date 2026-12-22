import {notFound,permanentRedirect} from "next/navigation";
import {getBlogPost,postHref} from "../../../../lib/blog";
/** Tips are blog articles; an address under /tips leads to the article itself so each one has a single address. */
export default async function TipPage({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const found=await getBlogPost("bg",slug);
 if(!found||found.post.section!=="tricks")notFound();
 permanentRedirect(postHref(found.post));
}
