import type {Metadata} from "next";
import "@fontsource-variable/playfair-display";
import "./globals.css";
import {SiteShell} from "@/components/SiteShell";
import {NotFoundContent} from "@/components/NotFoundContent";

export const metadata:Metadata={title:"Страницата не е намерена · Page not found | КоШиЯм",robots:{index:false,follow:false}};

/** Unmatched URLs anywhere on koshiyam.app. Bulgarian first (the main audience), with the English way out underneath. */
export default function GlobalNotFound(){
 return <html lang="bg"><body>
  <SiteShell lang="bg"><NotFoundContent lang="bg"/><div lang="en"><NotFoundContent lang="en" secondary/></div></SiteShell>
 </body></html>;
}
