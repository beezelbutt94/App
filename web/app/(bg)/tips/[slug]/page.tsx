import {notFound,permanentRedirect,redirect} from "next/navigation";
import {readPublished,tipDestination} from "../../../../lib/editorialFeed";
/** Tips are blog articles; an address under /tips leads to the article itself so each one has a single address. */
export default async function TipPage({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const destination=tipDestination(await readPublished("bg","tricks"),slug);
 if(destination.to==="article")permanentRedirect(destination.href);
 // The read failed, so nothing is known about this article: the list says so. A temporary redirect, not a "not found".
 if(destination.to==="list")redirect("/tips");
 notFound();
}
