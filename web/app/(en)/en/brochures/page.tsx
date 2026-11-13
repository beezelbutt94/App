import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {BrochuresPage} from "@/components/BrochuresPage";
export const revalidate=900;
export const metadata:Metadata={title:"This week's brochures",description:"Current brochures from Lidl, Kaufland, BILLA, Fantastico, T Market, CBA and METRO in one place, refreshed every morning.",alternates:{canonical:"/en/brochures",languages:{bg:"/broshuri",en:"/en/brochures"}}};
export default function Page(){return <SiteShell lang="en" alternate="/broshuri"><BrochuresPage lang="en"/></SiteShell>;}
